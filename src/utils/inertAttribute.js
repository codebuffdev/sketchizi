// React 18 does not know the `inert` attribute: `inert={true}` is dropped (with a console warning), so the element
// stays focusable and clickable. An empty string renders `inert=""`, which is what the browser reads. React 19 accepts
// booleans; this helper keeps both correct.
export const inertAttr = (inert) => (inert ? "" : undefined);
