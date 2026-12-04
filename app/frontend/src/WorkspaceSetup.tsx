import { Plus, Trash2 } from "lucide-react";
import {
  WORKSPACE_RULES,
  createWorkspaceRelationship,
  workspaceErrors,
} from "./workspace";
import type { WorkspaceDraft, WorkspaceRelationship } from "./workspace";
import "./workspace.css";

export function WorkspaceSetup({
  draft,
  onChange,
}: {
  draft: WorkspaceDraft;
  onChange: (draft: WorkspaceDraft) => void;
}) {
  const errors = workspaceErrors(draft);
  function updateRelationship(
    id: string,
    patch: Partial<WorkspaceRelationship>,
  ) {
    onChange({
      ...draft,
      relationships: draft.relationships.map((r) =>
        r.id === id ? { ...r, ...patch } : r,
      ),
    });
  }
  return (
    <section
      className="workspace-setup"
      aria-labelledby="workspace-setup-title"
    >
      <div>
        <h3 id="workspace-setup-title">Set up your company</h3>
        <p className="muted">
          Name each department and tool investment. Your entries stay as a draft
          until you confirm the import.
        </p>
      </div>
      <label className="field">
        Company name
        <input
          aria-label="New company name"
          placeholder="e.g. Acme Software"
          value={draft.companyName}
          onChange={(e) => onChange({ ...draft, companyName: e.target.value })}
        />
      </label>
      {draft.relationships.map((r, i) => (
        <fieldset className="workspace-relationship" key={r.id}>
          <legend>
            Investment {i + 1}
            {r.name ? `: ${r.name}` : ""}
          </legend>
          <div className="workspace-fields">
            <label className="field">
              Investment name
              <input
                aria-label={`Investment ${i + 1} name`}
                placeholder="e.g. Support assistant"
                value={r.name}
                onChange={(e) =>
                  updateRelationship(r.id, { name: e.target.value })
                }
              />
            </label>
            <label className="field">
              Department
              <input
                aria-label={`Investment ${i + 1} department`}
                placeholder="e.g. Customer Support"
                value={r.department}
                onChange={(e) =>
                  updateRelationship(r.id, { department: e.target.value })
                }
              />
            </label>
            <label className="field">
              AI tool
              <input
                aria-label={`Investment ${i + 1} tool`}
                placeholder="e.g. Helpdesk assistant"
                value={r.tool}
                onChange={(e) =>
                  updateRelationship(r.id, { tool: e.target.value })
                }
              />
            </label>
            <label className="field">
              Investment start date
              <input
                type="date"
                aria-label={`Investment ${i + 1} start date`}
                value={r.startDate}
                onChange={(e) =>
                  updateRelationship(r.id, { startDate: e.target.value })
                }
              />
            </label>
          </div>
          <label className="field">
            Comparison baseline (optional)
            <input
              aria-label={`Investment ${i + 1} baseline`}
              placeholder="e.g. October manual handling sample; blank means Unknown"
              value={r.baseline}
              onChange={(e) =>
                updateRelationship(r.id, { baseline: e.target.value })
              }
            />
          </label>
          <details>
            <summary>Company thresholds and optional tool details</summary>
            <p className="small muted">
              Only enter thresholds your company has agreed. Blank means
              Unknown; Northwind demo policy is never copied.
            </p>
            <div className="workspace-fields">
              <label className="field">
                Tool category
                <input
                  value={r.category}
                  onChange={(e) =>
                    updateRelationship(r.id, { category: e.target.value })
                  }
                />
              </label>
              <label className="field">
                Tool vendor
                <input
                  value={r.vendor}
                  onChange={(e) =>
                    updateRelationship(r.id, { vendor: e.target.value })
                  }
                />
              </label>
              {WORKSPACE_RULES.map((rule) => (
                <label className="field" key={rule.key}>
                  {rule.label} ({rule.unit})
                  <input
                    type="number"
                    min="0"
                    step={rule.unit.includes("tasks") ? "1" : "any"}
                    aria-label={`Investment ${i + 1} ${rule.label}`}
                    placeholder="Unknown"
                    value={r.thresholds[rule.key]}
                    onChange={(e) =>
                      updateRelationship(r.id, {
                        thresholds: {
                          ...r.thresholds,
                          [rule.key]: e.target.value,
                        },
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </details>
          {draft.relationships.length > 1 && (
            <button
              className="text-button"
              type="button"
              aria-label={`Remove investment ${i + 1}`}
              onClick={() =>
                onChange({
                  ...draft,
                  relationships: draft.relationships.filter(
                    (item) => item.id !== r.id,
                  ),
                  pilotMappings: {},
                  defaultPilotId: "",
                })
              }
            >
              <Trash2 size={16} />
              Remove investment
            </button>
          )}
        </fieldset>
      ))}
      <button
        className="button secondary"
        type="button"
        onClick={() =>
          onChange({
            ...draft,
            relationships: [
              ...draft.relationships,
              createWorkspaceRelationship(),
            ],
          })
        }
      >
        <Plus size={16} />
        Add department / tool investment
      </button>
      {errors.length > 0 ? (
        <p className="small muted">
          Complete company name, investment name, department, tool and start
          date to continue. Baselines and thresholds may remain Unknown.
        </p>
      ) : (
        <p className="workspace-ready" role="status">
          {draft.companyName}: {draft.relationships.length} investment
          {draft.relationships.length === 1 ? "" : "s"} ready to match with your
          CSV.
        </p>
      )}
    </section>
  );
}
