/** Reads `version` from the extension manifest when running in a Chromium extension. */
export function readExtensionVersion(): string {
  if (typeof chrome !== "undefined" && chrome.runtime?.getManifest) {
    return chrome.runtime.getManifest().version;
  }
  return "";
}
