use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime, Url,
};

/// Whether the main webview may load `url`. Feed content is third-party HTML:
/// besides links (handled in the frontend), a meta refresh, a form, the context
/// menu or a drop could all replace the app with a web page.
///
/// On Linux and macOS, iframe navigations go through here too, so the sources of
/// the CSP `frame-src` have to be allowed.
fn is_allowed(url: &Url, dev: bool) -> bool {
    match (url.scheme(), url.host_str()) {
        // The bundled app: `tauri://localhost`, or `tauri.localhost` on Windows
        ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost")) => true,
        ("http", Some("localhost")) => dev && url.port() == Some(1420),
        ("about", _) => true,
        ("https", Some("www.youtube-nocookie.com")) => url.path().starts_with("/embed/"),
        ("https", Some("stayup-api.r-sik.workers.dev")) => {
            url.path().starts_with("/embed/youtube/")
        }
        _ => false,
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("navigation-guard")
        .on_navigation(|webview, url| {
            // The OAuth window has to browse the provider's pages
            webview.label() != "main" || is_allowed(url, tauri::is_dev())
        })
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn allowed(url: &str, dev: bool) -> bool {
        is_allowed(&url.parse().unwrap(), dev)
    }

    #[test]
    fn allows_the_app_and_its_embeds() {
        for url in [
            "tauri://localhost/",
            "http://tauri.localhost/index.html",
            "https://tauri.localhost/",
            "about:blank",
            "https://www.youtube-nocookie.com/embed/abcd1234",
            "https://stayup-api.r-sik.workers.dev/embed/youtube/abcd1234",
        ] {
            assert!(allowed(url, false), "{url}");
        }
    }

    #[test]
    fn blocks_everything_else() {
        for url in [
            "https://example.com/",
            "http://localhost:1420/",
            "https://www.youtube-nocookie.com/watch?v=abcd1234",
            "https://stayup-api.r-sik.workers.dev/auth",
            "https://tauri.localhost.example.com/",
            "file:///etc/hosts",
            "data:text/html,x",
            "mailto:a@example.com",
        ] {
            assert!(!allowed(url, false), "{url}");
        }
    }

    #[test]
    fn allows_the_dev_server_in_dev_only() {
        assert!(allowed("http://localhost:1420/", true));
        assert!(!allowed("http://localhost:3000/", true));
    }
}
