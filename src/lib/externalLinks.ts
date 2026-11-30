import { openUrl } from "@/lib/utils"

/** No link may navigate the app's webview away: web links open in the system
 *  browser. A middle click fires `auxclick`, not `click`, and the links of an
 *  HTML body have no handler of their own, hence this document-level one. */
function handleLinkClick(e: MouseEvent) {
  // button 2 is the context menu
  if (e.button > 1) return
  // <area> of an image map and SVG links (`xlink:href`) navigate too
  const link = (e.target as Element).closest?.("a, area")
  const href = link?.getAttribute("href") ?? link?.getAttribute("xlink:href")
  if (href == null) return
  // In-page anchors stay native on a left click
  if (e.button === 0 && href.startsWith("#")) return

  // Already handled by the link itself (left click on a templated link)
  const handled = e.defaultPrevented
  e.preventDefault()
  if (handled) return

  // A relative link resolves to the app's own origin: nothing to open
  const url = URL.parse(href, document.baseURI)
  if (!url || url.origin === window.location.origin) return
  if (/^(https?|mailto|tel):$/.test(url.protocol)) void openUrl(url.href)
}

export function interceptExternalLinks(): () => void {
  document.addEventListener("click", handleLinkClick)
  document.addEventListener("auxclick", handleLinkClick)
  return () => {
    document.removeEventListener("click", handleLinkClick)
    document.removeEventListener("auxclick", handleLinkClick)
  }
}
