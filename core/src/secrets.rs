//! The user's Anthropic API key lives in the OS keychain (macOS Keychain,
//! Windows Credential Manager, Linux Secret Service). Env var is a dev fallback.
use anyhow::{Context, Result};

const SERVICE: &str = "ai-template-studio";
const USER: &str = "anthropic_api_key";

fn entry() -> Result<keyring::Entry> {
    Ok(keyring::Entry::new(SERVICE, USER)?)
}

pub fn set_api_key(key: &str) -> Result<()> {
    entry()?.set_password(key.trim()).context("could not write to the OS keychain")
}

pub fn delete_api_key() -> Result<()> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.into()),
    }
}

/// Keychain first, then ANTHROPIC_API_KEY. None means "let the SDK resolve credentials".
pub fn get_api_key() -> Option<String> {
    if let Ok(e) = entry() {
        if let Ok(k) = e.get_password() {
            return Some(k);
        }
    }
    std::env::var("ANTHROPIC_API_KEY").ok().filter(|k| !k.is_empty())
}
