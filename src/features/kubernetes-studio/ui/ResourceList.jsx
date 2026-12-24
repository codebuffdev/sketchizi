import { useMemo, useState } from "react";
import { FAMILIES, familyOf, isClusterWide, kubernetesFacts, kubernetesIcon, spaced } from "../kubernetesFacts.js";

const SEARCH_FROM = 12;

/** The resources of the manifest by what they are for. A click shows one in the YAML; the pencil opens it on its own. */
export default function ResourceList({ resources, worst, onShow, onEdit }) {
  const [query, setQuery] = useState("");
  const namespaces = useMemo(() => new Set(resources.filter((resource) => !isClusterWide(resource.kind)).map((resource) => resource.namespace)), [resources]);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = resources.filter((resource) => {
    const text = `${resource.name} ${resource.kind} ${spaced(resource.kind)} ${isClusterWide(resource.kind) ? "" : resource.namespace}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  return (
    <div className="k8s-studio-resource-list">
      {(resources.length >= SEARCH_FROM || query) && <input type="search" className="devops-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${resources.length} resources`} aria-label="Search resources" />}
      {resources.length > 0 && !found.length && <p className="devops-none" role="status">Nothing matches “{query}”.</p>}
      {FAMILIES.map(([family, title]) => {
        const mine = found.filter((resource) => familyOf(resource.kind) === family);
        if (!mine.length) return null;
        return (
          <section key={family} aria-label={title}>
            <h3>{title} <span>{mine.length}</span></h3>
            <div className="devops-tiles">
              {mine.map((resource) => {
                const fact = kubernetesFacts(resource).find(Boolean);
                const about = [spaced(resource.kind), fact, namespaces.size > 1 && !isClusterWide(resource.kind) ? resource.namespace : ""].filter(Boolean).join(" · ");
                const problem = worst.get(`${resource.kind}/${resource.name}`);
                return (
                  <article className="devops-tile" key={resource.id}>
                    <button type="button" className="devops-tile-main" onClick={() => onShow(resource)} title={`${resource.kind}/${resource.name}\n${about}`}>
                      <img src={kubernetesIcon(resource.kind).src} alt="" />
                      <span><strong>{resource.name}</strong><small>{about}</small></span>
                      {problem && <i className={`is-${problem}`} role="img" aria-label={problem === "error" ? "Has an error" : "Has a warning"} />}
                    </button>
                    <button type="button" className="devops-tile-edit" onClick={() => onEdit(resource)} aria-label={`Edit ${resource.kind}/${resource.name}`} title="Edit on its own">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></svg>
                    </button>
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
