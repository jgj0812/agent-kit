use serde::{Deserialize, Serialize};
use std::fs;
use std::net::{IpAddr, Ipv4Addr};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use url::{Host, Url};

static NEXT_ID: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ServerProfile {
    pub id: String,
    pub name: String,
    pub url: String,
    #[serde(default)]
    pub last_used_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ProfileStore {
    #[serde(default)]
    pub profiles: Vec<ServerProfile>,
    #[serde(default)]
    pub active_id: Option<String>,
    #[serde(default = "default_true")]
    pub auto_connect: bool,
    #[serde(default = "default_true")]
    pub alerts_enabled: bool,
}

fn default_true() -> bool {
    true
}

impl Default for ProfileStore {
    fn default() -> Self {
        Self {
            profiles: Vec::new(),
            active_id: None,
            auto_connect: true,
            alerts_enabled: true,
        }
    }
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn is_allowed_ipv4(ip: Ipv4Addr) -> bool {
    let [a, b, _, _] = ip.octets();
    ip.is_loopback()
        || a == 10
        || (a == 172 && (16..=31).contains(&b))
        || (a == 192 && b == 168)
        || (a == 100 && (64..=127).contains(&b)) // Tailscale CGNAT
        || (a == 169 && b == 254)
}

fn is_allowed_host(host: &Host<&str>) -> bool {
    match host {
        Host::Ipv4(ip) => is_allowed_ipv4(*ip),
        Host::Ipv6(ip) => ip.is_loopback() || ((ip.segments()[0] & 0xfe00) == 0xfc00),
        Host::Domain(domain) => {
            let d = domain.to_ascii_lowercase();
            if d == "localhost"
                || d.ends_with(".ts.net")
                || d.ends_with(".local")
                || d.ends_with(".lan")
                || d.ends_with(".home.arpa")
            {
                return true;
            }
            if let Ok(ip) = d.parse::<IpAddr>() {
                return match ip {
                    IpAddr::V4(v4) => is_allowed_ipv4(v4),
                    IpAddr::V6(v6) => v6.is_loopback() || ((v6.segments()[0] & 0xfe00) == 0xfc00),
                };
            }
            false
        }
    }
}

/// AI공방 서버 주소 검증: http/https + 사설 IP·루프백·Tailscale(.ts.net)·로컬 도메인만 허용.
pub fn validate_server_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("서버 주소를 입력해 주세요.".into());
    }
    let candidate = if trimmed.contains("://") {
        trimmed.to_string()
    } else {
        format!("http://{trimmed}")
    };
    let parsed = Url::parse(&candidate).map_err(|_| "올바른 주소 형식이 아닙니다.".to_string())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("http:// 또는 https:// 주소만 사용할 수 있습니다.".into());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("주소에 사용자 정보는 넣을 수 없습니다.".into());
    }
    if parsed.query().is_some() || parsed.fragment().is_some() {
        return Err("서버 기본 주소만 입력해 주세요 (경로·쿼리 제외).".into());
    }
    if parsed.path() != "/" && !parsed.path().is_empty() {
        return Err("서버 기본 주소만 입력해 주세요 (하위 경로 제외).".into());
    }
    let host = parsed
        .host()
        .ok_or_else(|| "서버 호스트를 확인할 수 없습니다.".to_string())?;
    if !is_allowed_host(&host) {
        return Err(
            "집 Wi-Fi(사설 IP), localhost 또는 Tailscale(.ts.net) 주소만 연결할 수 있습니다."
                .into(),
        );
    }
    let mut normalized = format!("{}://{}", parsed.scheme(), host);
    if let Some(port) = parsed.port() {
        normalized.push_str(&format!(":{port}"));
    }
    Ok(normalized)
}

impl ProfileStore {
    pub fn load(path: &Path) -> Self {
        fs::read_to_string(path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, path: &Path) -> Result<(), String> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("폴더 생성 실패: {e}"))?;
        }
        let body =
            serde_json::to_string_pretty(self).map_err(|e| format!("저장 형식 오류: {e}"))?;
        fs::write(path, format!("{body}\n")).map_err(|e| format!("파일 쓰기 실패: {e}"))
    }

    pub fn upsert(
        &mut self,
        id: Option<String>,
        name: &str,
        raw_url: &str,
    ) -> Result<ServerProfile, String> {
        let url = validate_server_url(raw_url)?;
        let clean_name = name.trim();
        let label = if clean_name.is_empty() {
            url.trim_start_matches("http://")
                .trim_start_matches("https://")
                .to_string()
        } else {
            clean_name.chars().take(40).collect()
        };
        if let Some(existing_id) = id {
            if let Some(item) = self.profiles.iter_mut().find(|p| p.id == existing_id) {
                item.name = label;
                item.url = url;
                return Ok(item.clone());
            }
        }
        if let Some(existing) = self
            .profiles
            .iter_mut()
            .find(|p| p.url.eq_ignore_ascii_case(&url))
        {
            existing.name = label;
            return Ok(existing.clone());
        }
        let seq = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        let new_id = format!("srv-{}-{seq}", now_ms());
        let profile = ServerProfile {
            id: new_id.clone(),
            name: label,
            url,
            last_used_at: 0,
        };
        self.profiles.push(profile.clone());
        if self.active_id.is_none() {
            self.active_id = Some(new_id);
        }
        Ok(profile)
    }

    pub fn remove(&mut self, id: &str) -> bool {
        let before = self.profiles.len();
        self.profiles.retain(|p| p.id != id);
        if self.active_id.as_deref() == Some(id) {
            self.active_id = self.profiles.first().map(|p| p.id.clone());
        }
        self.profiles.len() != before
    }

    pub fn activate(&mut self, id: &str) -> Result<ServerProfile, String> {
        let now = now_ms();
        let item = self
            .profiles
            .iter_mut()
            .find(|p| p.id == id)
            .ok_or_else(|| "저장된 서버를 찾을 수 없습니다.".to_string())?;
        item.last_used_at = now;
        self.active_id = Some(item.id.clone());
        Ok(item.clone())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_lan_tailscale_and_localhost() {
        assert_eq!(
            validate_server_url("192.168.0.15:8765").unwrap(),
            "http://192.168.0.15:8765"
        );
        assert_eq!(
            validate_server_url("https://home-pc.tail1234.ts.net/").unwrap(),
            "https://home-pc.tail1234.ts.net"
        );
        assert_eq!(
            validate_server_url("http://100.80.1.2:8765").unwrap(),
            "http://100.80.1.2:8765"
        );
        assert_eq!(
            validate_server_url("http://localhost:8765").unwrap(),
            "http://localhost:8765"
        );
    }

    #[test]
    fn rejects_public_and_malformed_urls() {
        assert!(validate_server_url("https://example.com").is_err());
        assert!(validate_server_url("http://8.8.8.8:8765").is_err());
        assert!(validate_server_url("javascript:alert(1)").is_err());
        assert!(validate_server_url("http://192.168.0.15:8765/api/me").is_err());
        assert!(validate_server_url("http://user:pass@192.168.0.15:8765").is_err());
    }

    #[test]
    fn profile_store_crud_and_persistence() {
        let dir = std::env::temp_dir().join(format!("ak-agb-test-{}", now_ms()));
        let file = dir.join("profiles.json");
        let mut store = ProfileStore::default();
        let a = store.upsert(None, "집 Wi-Fi", "192.168.0.15:8765").unwrap();
        let b = store
            .upsert(None, "Tailscale", "https://my-pc.tail99.ts.net")
            .unwrap();
        assert_eq!(store.profiles.len(), 2);
        assert_eq!(store.active_id.as_deref(), Some(a.id.as_str()));

        store.activate(&b.id).unwrap();
        store.save(&file).unwrap();

        let loaded = ProfileStore::load(&file);
        assert_eq!(loaded.active_id.as_deref(), Some(b.id.as_str()));
        assert_eq!(loaded.profiles.len(), 2);

        let mut loaded = loaded;
        assert!(loaded.remove(&b.id));
        assert_eq!(loaded.active_id.as_deref(), Some(a.id.as_str()));

        let _ = fs::remove_dir_all(&dir);
    }
}
