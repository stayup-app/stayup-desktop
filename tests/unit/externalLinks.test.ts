import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { open } from "@tauri-apps/plugin-shell"
import { interceptExternalLinks } from "@/lib/externalLinks"

let stop: () => void

beforeEach(() => {
  vi.clearAllMocks()
  stop = interceptExternalLinks()
})

afterEach(() => {
  stop()
  document.body.innerHTML = ""
})

/** Clicks a link (on a child of it) and tells whether navigation was cancelled. */
function clickLink(href: string, button: number, prevented = false): boolean {
  document.body.innerHTML = `<a href="${href}"><span>link</span></a>`
  if (prevented) document.querySelector("a")!.onclick = (e) => e.preventDefault()
  const event = new MouseEvent(button === 0 ? "click" : "auxclick", {
    bubbles: true,
    cancelable: true,
    button,
  })
  return !document.querySelector("span")!.dispatchEvent(event)
}

describe("interceptExternalLinks", () => {
  it.each([0, 1])("opens a web link in the system browser (button %i)", (button) => {
    expect(clickLink("https://example.com/a", button)).toBe(true)
    expect(open).toHaveBeenCalledExactlyOnceWith("https://example.com/a")
  })

  it("opens a mailto link outside the app", () => {
    expect(clickLink("mailto:a@example.com", 1)).toBe(true)
    expect(open).toHaveBeenCalledWith("mailto:a@example.com")
  })

  it.each([
    ['<map><area href="https://example.com/x"></map>', "area"],
    ['<svg><a href="https://example.com/x"><rect></rect></a></svg>', "rect"],
    ['<svg><a xlink:href="https://example.com/x"><rect></rect></a></svg>', "rect"],
  ])("handles %s", (html, target) => {
    document.body.innerHTML = html
    const event = new MouseEvent("click", { bubbles: true, cancelable: true })
    expect(document.querySelector(target)!.dispatchEvent(event)).toBe(false)
    expect(open).toHaveBeenCalledExactlyOnceWith("https://example.com/x")
  })

  it("blocks a malformed URL", () => {
    expect(clickLink("http://[", 0)).toBe(true)
    expect(open).not.toHaveBeenCalled()
  })

  it("leaves an anchor without href alone", () => {
    document.body.innerHTML = "<a>name</a>"
    const event = new MouseEvent("click", { bubbles: true, cancelable: true })
    expect(document.querySelector("a")!.dispatchEvent(event)).toBe(true)
  })

  it("does not open twice a link that already handled its click", () => {
    clickLink("https://example.com/a", 0, true)
    expect(open).not.toHaveBeenCalled()
  })

  it.each(["/relative/page", "file:///etc/hosts"])("blocks %s without opening it", (href) => {
    expect(clickLink(href, 1)).toBe(true)
    expect(open).not.toHaveBeenCalled()
  })

  it("leaves an in-page anchor native on a left click only", () => {
    expect(clickLink("#section", 0)).toBe(false)
    expect(clickLink("#section", 1)).toBe(true)
    expect(open).not.toHaveBeenCalled()
  })

  it("ignores the right button", () => {
    expect(clickLink("https://example.com", 2)).toBe(false)
    expect(open).not.toHaveBeenCalled()
  })

  it("ignores clicks outside a link", () => {
    document.body.innerHTML = "<span>text</span>"
    document.querySelector("span")!.click()
    expect(open).not.toHaveBeenCalled()
  })

  it("stops intercepting once removed", () => {
    stop()
    clickLink("https://example.com", 1)
    expect(open).not.toHaveBeenCalled()
  })
})
