"use client";

import { Wbs } from "@/features/plan/wbs";
import { ProjectHeader, ProjectScreen } from "@/features/projects/project-screen";
import { useI18n } from "@/lib/i18n";

export default function ProjectWbsPage() {
  const { t } = useI18n();
  return (
    <ProjectScreen>
      {(project) => (
        <>
          <ProjectHeader project={project} title={t("project.tab.wbs")} />
          <Wbs project={project} />
        </>
      )}
    </ProjectScreen>
  );
}
