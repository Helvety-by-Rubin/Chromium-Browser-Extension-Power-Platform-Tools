import type { ReactNode } from "react";
import {
  SETTINGS_SECTION_DESCRIPTION_CLASS,
  SETTINGS_SECTION_INTRO_CLASS,
  SETTINGS_SECTION_TITLE_CLASS,
} from "../popup-layout";
import { SettingsInfoAlert } from "./SettingsInfoAlert";

type SettingsSectionHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  descriptionTone?: "supporting" | "info";
};

/** Section title and description. */
export function SettingsSectionHeader({
  title,
  description,
  descriptionTone = "supporting",
}: SettingsSectionHeaderProps) {
  return (
    <div className={SETTINGS_SECTION_INTRO_CLASS}>
      <h2 className={SETTINGS_SECTION_TITLE_CLASS}>{title}</h2>
      {description ? (
        descriptionTone === "info" ? (
          <SettingsInfoAlert>{description}</SettingsInfoAlert>
        ) : (
          <div className={SETTINGS_SECTION_DESCRIPTION_CLASS}>{description}</div>
        )
      ) : null}
    </div>
  );
}
