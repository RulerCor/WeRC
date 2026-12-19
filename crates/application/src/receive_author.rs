//! Resolve group authors from exact rows in the current account's message databases.
use crate::{Application, backfill::BoundSource};
use std::{path::Path, sync::atomic::AtomicBool};
use werc_domain::{
    AppError, AppResult,
    live::{LiveConversationSelection, LiveMessageQuery, is_group_account},
    receive::{ReceivedRoute, ReceivedText, author_username},
};

type GroupIdentity = (String, Option<Vec<String>>);

pub(crate) fn group_author_candidate<'a>(
    login: &str,
    route: Option<&'a ReceivedRoute>,
    message: &ReceivedText,
) -> Option<(&'a ReceivedRoute, i64)> {
    let route = route.filter(|r| r.valid_for(login) && is_group_account(&r.conversation))?;
    if !matches!(
        message.message_type,
        1 | 3 | 34 | 42 | 43 | 47 | 48 | 49 | 50 | 62
    ) {
        return None;
    }
    // Native receive supplies the uint64 bit pattern; SQLite stores signed i64.
    let id = message
        .native_message_id
        .parse::<u64>()
        .ok()
        .filter(|id| *id != 0 && id.to_string() == message.native_message_id)? as i64;
    Some((route, id))
}

impl Application {
    /// Page through the pre-upgrade observations. The scan checkpoint and enqueue
    /// commit together, independently of the native receive and API cursors.
    pub fn queue_receive_author_history_local(&self, account: &str) -> AppResult<()> {
        let Some((through, rows)) = self.repository.receive_author_history(account)? else {
            return Ok(());
        };
        let (context, revision) = self.checked_send_context(account, "filehelper")?;
        if self
            .enrolled_message_sources(account, &context.sender_id)?
            .is_empty()
        {
            return Ok(());
        }
        let next = rows.last().map_or(0, |(position, _)| position - 1);
        let mut positions = Vec::new();
        for (position, record) in rows {
            let payload = self.decrypt_received_text(account, record)?;
            if payload.sender_id == context.sender_id
                && payload
                    .group_author_id
                    .as_deref()
                    .is_none_or(|id| !author_username(id))
                && group_author_candidate(
                    &context.sender_id,
                    payload.route.as_ref(),
                    &payload.message,
                )
                .is_some()
            {
                positions.push(position);
            }
        }
        if self.checked_send_context(account, "filehelper")? != (context, revision) {
            return Err(context_changed());
        }
        self.repository
            .queue_receive_author_history(account, revision, through, next, &positions)
    }

    /// Runs independently of the native receive/ACK loop. The queue survives
    /// reconnects, and each successful write updates the original observation.
    pub fn step_receive_author_local(&self, account: &str) -> AppResult<bool> {
        let now = chrono::Utc::now().timestamp();
        let Some((position, attempts, historical)) =
            self.repository.next_receive_author(account, now)?
        else {
            return Ok(false);
        };
        let Ok(_history) = self.history_guard.try_lock() else {
            return Ok(false);
        };
        let (context, revision) = self.checked_send_context(account, "filehelper")?;
        let finish = |retry_at, author| {
            self.repository
                .finish_receive_author(account, position, revision, retry_at, author)
        };
        let Some((_, encrypted)) = self
            .repository
            .received_texts(account, position - 1, 1)?
            .into_iter()
            .find(|(p, _)| *p == position)
        else {
            finish(None, None)?;
            return Ok(true);
        };
        let digest = encrypted.content_digest.clone();
        let payload = self.decrypt_received_text(account, encrypted);
        let work = (|| {
            let mut payload = payload?;
            if payload.sender_id != context.sender_id {
                return Err(context_changed());
            }
            if payload
                .group_author_id
                .as_deref()
                .is_some_and(author_username)
            {
                return Ok(None);
            }
            let Some((route, id)) = group_author_candidate(
                &context.sender_id,
                payload.route.as_ref(),
                &payload.message,
            ) else {
                return Ok(None);
            };
            let sources = self.enrolled_message_sources(account, &context.sender_id)?;
            let lease = self.browse_lease("native-receive-author")?;
            let mut query = LiveMessageQuery::default();
            query.server_id = Some(id.to_string());
            let selection = LiveConversationSelection {
                username: route.conversation.clone(),
                before: None,
                include_anchor: false,
                newer_context: false,
                query: Some(query),
            };
            let identity = self.group_database_author(
                account,
                &selection,
                payload.message.message_type,
                &sources,
                &lease.cancel,
            )?;
            lease.check()?;
            if let Some((author, mentions)) = identity {
                payload.group_author_id = Some(author);
                payload.group_at_user_list = mentions;
                return self
                    .encrypt_received_text(account, &payload, digest)
                    .map(Some);
            }
            Ok(None)
        })();
        if self.checked_send_context(account, "filehelper")? != (context, revision) {
            return Err(context_changed());
        }
        match work {
            Ok(Some(protected)) => finish(None, Some(&protected))?,
            Ok(None) => {
                let retry_at = (!historical)
                    .then(|| [2, 5, 15, 45, 120, 300].get(attempts as usize))
                    .flatten()
                    .map(|delay| chrono::Utc::now().timestamp() + delay);
                finish(retry_at, None)?;
            }
            Err(error) => {
                // A source or reader outage is different from a successful lookup
                // with no matching row. Keep it eligible after reconnect/recovery.
                let delay = [2, 5, 15, 45, 120, 300][(attempts as usize).min(5)];
                finish(Some(chrono::Utc::now().timestamp() + delay), None)?;
                return Err(error);
            }
        }
        Ok(true)
    }

    fn group_database_author(
        &self,
        account: &str,
        selection: &LiveConversationSelection,
        kind: u32,
        sources: &[BoundSource],
        cancel: &AtomicBool,
    ) -> AppResult<Option<GroupIdentity>> {
        let query = selection.query.as_ref().ok_or_else(AppError::internal)?;
        let keys = self.live_keys_local(account)?;
        let mut available = false;
        let mut identity = None::<GroupIdentity>;
        for source in sources {
            let (binding, salt, fingerprint) =
                match self.live_read_binding(account, &source.database) {
                    Ok(binding) => binding,
                    // Old registrations may outlive a removed shard. There can be no
                    // conflicting live row in a file that is no longer present.
                    Err(e)
                        if e.code == "SOURCE_NOT_FOUND"
                            && matches!(Path::new(&source.database).try_exists(), Ok(false)) =>
                    {
                        continue;
                    }
                    Err(e) => return Err(e),
                };
            if salt != source.salt || fingerprint != source.fingerprint {
                return Err(AppError::new("LIVE_SOURCE_REPLACED", "作者核验来源已变化"));
            }
            let key = crate::keyring::key_for(&keys, &salt)?;
            available = true;
            let window = match self.provider.read_live_conversation(
                account,
                &source.database,
                &key,
                &fingerprint,
                selection,
                cancel,
            ) {
                Ok(window) => window,
                Err(error) if error.code == "LIVE_CONVERSATION_NOT_IN_SOURCE" => continue,
                Err(error) => return Err(error),
            };
            crate::live_view::encode_window(&window)?;
            if self.live_read_binding(account, &source.database)?.0 != binding {
                return Err(context_changed());
            }
            if window.has_older {
                return Ok(None);
            }
            for row in &window.rows {
                let Some(id) = row
                    .sender_username
                    .as_deref()
                    .filter(|id| author_username(id))
                else {
                    return Ok(None);
                };
                if !query.matches(row)
                    || row.message_type.parse::<u64>().ok().map(|v| v as u32) != Some(kind)
                {
                    return Ok(None);
                }
                let found = (id.to_owned(), row.at_user_list.clone());
                if identity.as_ref().is_some_and(|previous| *previous != found) {
                    return Ok(None);
                }
                identity.get_or_insert(found);
            }
        }
        if !available {
            return Err(AppError::new(
                "SOURCE_NOT_FOUND",
                "没有可用的作者核验消息来源",
            ));
        }
        Ok(identity)
    }
}

fn context_changed() -> AppError {
    AppError::new("RECEIVE_CONTEXT_CHANGED", "作者核验期间连接已变化")
}
