// How to solve the findings that come up most, with YAML to copy. The rest say in their own words what is wrong.

const FIXES = [
  [/has no readiness probe/, "Tell Kubernetes when the container can take traffic. Use a path and port that your app answers on.", `readinessProbe:
  httpGet:
    path: /
    port: 80
  initialDelaySeconds: 5
  periodSeconds: 10`],
  [/has no CPU or memory requests/, "Say what the container needs, so it is placed on a node with room for it.", `resources:
  requests:
    cpu: 100m
    memory: 128Mi`],
  [/has no CPU or memory limits/, "Set a ceiling, so one container cannot take a whole node. A LimitRange can do it for the namespace.", `resources:
  limits:
    cpu: 500m
    memory: 256Mi`],
  [/seccomp profile/, "Goes in the pod's spec.", `securityContext:
  seccompProfile:
    type: RuntimeDefault`],
  [/privilege escalation/, "Goes in the container.", `securityContext:
  allowPrivilegeEscalation: false`],
  [/does not enforce runAsNonRoot/, "Goes in the pod's spec or the container. The image must be able to run without root.", `securityContext:
  runAsNonRoot: true
  runAsUser: 1000`],
  [/read-only root filesystem/, "Goes in the container. Folders that the app writes to need a volume.", `securityContext:
  readOnlyRootFilesystem: true`],
  [/does not drop all Linux capabilities/, "Goes in the container.", `securityContext:
  capabilities:
    drop: ["ALL"]`],
  [/latest tag|no explicit tag or digest/, "Name the version, so every start uses the same image.", "image: nginx:1.27"],
  [/that volume is not declared/, "Add the volume to the pod's spec under the same name.", `volumes:
  - name: data
    emptyDir: {}`],
  [/must define at least one port/, "Add the port that the Service listens on.", `ports:
  - port: 80
    targetPort: 8080`],
  [/spec\.selector must include/, "The selector and the labels of the pod template must be the same.", `selector:
  matchLabels:
    app: web`],
  [/matches the Service selector|Selector rules must match|selector does not match a workload/, "Compare the selector with the labels in the workload's spec.template.metadata.labels: every one in the selector has to be there. Or the workload is in another file.", ""],
  [/is missing an image/, "Say which image the container runs.", "image: nginx:1.27"],
  [/not present in this manifest set|not in this manifest set/, "Nothing to do if it already exists in your cluster. Otherwise add its YAML here.", ""],
  [/Duplicate resource name/, "Rename one of the two, or delete the one you do not need. Kubernetes would keep only the last.", ""],
  [/^Expected apiVersion/, "Change apiVersion to the expected one. Fields may differ between versions.", ""],
];

/** `{ text, yaml }`, or null when the finding itself says what to do. */
export function kubernetesFix(message) {
  const fix = FIXES.find(([pattern]) => pattern.test(message));
  return fix ? { text: fix[1], yaml: fix[2] } : null;
}
