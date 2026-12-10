"use client";

import { ExportScreen } from "@/features/export/export-screen";
import { ProjectHeader, ProjectScreen } from "@/features/projects/project-screen";
import { useI18n } from "@/lib/i18n";

export default function ProjectExportPage() {
  const { t } = useI18n();
  return (
    <ProjectScreen>
      {(project) => (
        <>
          <div data-no-export>
            <ProjectHeader project={project} title={t("project.tab.export")} />
          </div>
          <ExportScreen project={project} />
        </>
      )}
    </ProjectScreen>
  );
}
