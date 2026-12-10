"use client";

import { Gantt } from "@/features/plan/gantt";
import { ProjectHeader, ProjectScreen } from "@/features/projects/project-screen";
import { useI18n } from "@/lib/i18n";

export default function ProjectGanttPage() {
  const { t } = useI18n();
  return (
    <ProjectScreen>
      {(project) => (
        <>
          <ProjectHeader project={project} title={t("project.tab.gantt")} />
          <Gantt project={project} />
        </>
      )}
    </ProjectScreen>
  );
}
