"use client";

import { Alert } from "@/components/ui/alert";
import { BudgetScreen } from "@/features/budget/budget-screen";
import { ProjectHeader, ProjectScreen } from "@/features/projects/project-screen";
import { useI18n } from "@/lib/i18n";

export default function ProjectBudgetPage() {
  const { t } = useI18n();
  return (
    <ProjectScreen>
      {(project) => (
        <>
          <div data-no-export>
            <ProjectHeader project={project} title={t("project.tab.budget")} />
          </div>
          {project.role === "manager" ? <BudgetScreen project={project} /> : <Alert>{t("budget.managersOnly")}</Alert>}
        </>
      )}
    </ProjectScreen>
  );
}
