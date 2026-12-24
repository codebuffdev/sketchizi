/** Why two resources are connected, in plain words. */
export function describeTerraformLink({ kind, via }, nodes) {
  const last = via.map((id) => nodes.get(id));
  const role = last.find((node) => node.type === "aws_iam_role") || last.find((node) => node.fold === "rights");
  if (role) return `Allowed by ${role.id}.`;
  if (last[0]?.fold === "group") return `Let in by ${last[0].id}.`;
  if (via.length) return `Through ${via.slice(0, 2).join(" and ")}${via.length > 2 ? ` and ${via.length - 2} more` : ""}.`;
  return kind === "access" ? "Uses it." : "Refers to it directly.";
}
