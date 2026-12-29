import { useTranslations } from "next-intl";
import type { Scope } from "./api";
import { useSlice } from "./selectors";
import { Profile, ExperienceChart } from "./overview";
export default function PersonalDetail({ scope }: { scope: Scope }) {
  const t = useTranslations(),
    roles = useSlice(scope, (s) => s.player.earned);
  return (
    <>
      {roles?.length ? (
        <p>
          {t("roles")} · {roles.join(", ")}
        </p>
      ) : null}
      <Profile scope={scope} />
      <ExperienceChart scope={scope} />
    </>
  );
}
