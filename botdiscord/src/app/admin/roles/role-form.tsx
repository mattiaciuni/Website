import type { DiscordRoleSnapshot, ManagementRole } from "@prisma/client";
import { Field } from "@/components/ui";
import { PERMISSION_GROUPS } from "@/lib/permissions";
import { saveManagementRoleAction } from "./actions";

export function RoleForm({
  role,
  roles,
  discordRoles,
}: {
  role?: ManagementRole;
  roles: ManagementRole[];
  discordRoles: DiscordRoleSnapshot[];
}) {
  return (
    <form action={saveManagementRoleAction} className="form-grid">
      {role ? <input type="hidden" name="id" value={role.id} /> : null}
      <Field label="Nome">
        <input type="text" name="name" defaultValue={role?.name ?? ""} required />
      </Field>
      <Field label="Chiave" hint="Identificativo univoco, es. responsabile_ems">
        <input type="text" name="key" defaultValue={role?.key ?? ""} required disabled={role?.system} />
      </Field>
      <Field label="Categoria">
        <input type="text" name="category" defaultValue={role?.category ?? "Staff"} />
      </Field>
      <Field label="Colore">
        <input type="text" name="color" defaultValue={`#${(role?.color ?? 5078256).toString(16).padStart(6, "0")}`} />
      </Field>
      <Field label="Ruolo Discord collegato" hint="Il ruolo resta sul server: eliminare il ruolo gestionale non lo tocca.">
        <select name="discordRoleId" defaultValue={role?.discordRoleId ?? ""}>
          <option value="">— non collegato —</option>
          {discordRoles
            .slice()
            .sort((a, b) => b.position - a.position)
            .map((discordRole) => (
              <option key={discordRole.roleId} value={discordRole.roleId}>
                {discordRole.name} · {discordRole.roleId}
              </option>
            ))}
        </select>
      </Field>
      <Field label="Livello gerarchico" hint="Numero più alto = più in alto">
        <input type="number" name="hierarchyLevel" defaultValue={role?.hierarchyLevel ?? 0} />
      </Field>
      <Field label="Ruolo superiore (eredita i permessi)">
        <select name="parentRoleId" defaultValue={role?.parentRoleId ?? ""}>
          <option value="">— nessuno —</option>
          {roles
            .filter((item) => item.id !== role?.id)
            .map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
        </select>
      </Field>
      <Field label="Permessi Discord (ID separati da virgola)" hint="Solo informativi per il ruolo Discord collegato.">
        <input type="text" name="discordPermissions" defaultValue={(role?.discordPermissions ?? []).join(", ")} />
      </Field>
      <Field label="Sezioni amministrative" hint="Etichette separate da virgola (es. Community, Ticket).">
        <input type="text" name="sections" defaultValue={(role?.sections ?? []).join(", ")} />
      </Field>

      <div className="field span-2">
        <label>Permessi del sito</label>
        <div className="permission-grid">
          {PERMISSION_GROUPS.map((group) => (
            <div key={group.key} className="permission-group">
              <div className="permission-group-label">{group.label}</div>
              {group.permissions.map((permission) => (
                <label key={permission.key} className="check-row">
                  <input
                    type="checkbox"
                    name="sitePermissions"
                    value={permission.key}
                    defaultChecked={(role?.sitePermissions ?? []).includes(permission.key)}
                  />
                  <span className="mono-cell small">{permission.key}</span>
                  <span className="muted small">{permission.label}</span>
                </label>
              ))}
            </div>
          ))}
        </div>
        <span className="hint">Puoi configurare solo permessi che possiedi già: nessuna escalation.</span>
      </div>

      <div className="row">
        <label className="check-row">
          <input type="checkbox" name="readOnly" defaultChecked={role?.readOnly ?? false} />
          <span>Solo lettura</span>
        </label>
        <label className="check-row">
          <input type="checkbox" name="active" defaultChecked={role?.active ?? true} />
          <span>Attivo</span>
        </label>
      </div>

      <div className="field">
        <button type="submit" className="btn primary">
          {role ? "Salva ruolo" : "Crea ruolo"}
        </button>
      </div>
    </form>
  );
}
