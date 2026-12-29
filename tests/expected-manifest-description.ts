/**
 * Expected `description` in `public/manifest.json` (Chrome installed-extensions blurb).
 * Keep identical to `POWER_PLATFORM_CONFIGURATOR.publicSummary` in `CasparRubin/Web-Apps`
 * (`lib/config.ts`), synced with this repo's `public/manifest.json` in
 * `Helvety-by-Rubin/Chromium-Browser-Extension-Power-Platform-Tools`.
 *
 * Chrome caps manifest `description` at **132** characters. Helvety Solutions cards use the
 * longer `POWER_PLATFORM_CONFIGURATOR.solutionCardSuffix` in `Web-Apps/lib/config.ts`.
 */
export const EXPECTED_MANIFEST_DESCRIPTION =
  "Choose classic or new designer for Power Automate flow/run URLs. Control survey flags. Reveal or enable Power Apps form elements." as const;

/** Chrome Web Store manifest `description` maximum length. */
export const MANIFEST_DESCRIPTION_MAX_LENGTH = 132 as const;
