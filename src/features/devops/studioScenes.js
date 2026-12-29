/** Everything that draws a studio's diagram, and the font it is written in. */
export async function loadStudioScenes() {
  const [parts, products, kubernetes, compose, sql, terraform, actions, compared] = await Promise.all([
    import("./diagramParts.js"), import("./productIcons.js"), import("../kubernetes-studio/kubernetesDiagramScene.js"),
    import("../docker-compose/composeDiagramScene.js"), import("../sql-studio/sqlDiagramScene.js"), import("../terraform-studio/terraformDiagramScene.js"),
    import("../actions-studio/workflowDiagramScene.js"),
    import("./compare/comparisonScene.js"),
    document.fonts?.load('16px "Kalam"', "Kalam").catch(() => {}),
  ]);
  return { ...parts, ...products, ...kubernetes, ...compose, ...sql, ...terraform, ...actions, ...compared };
}
