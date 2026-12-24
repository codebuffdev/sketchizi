// What the resources of AWS, Azure and Google Cloud are: their name and picture, where they stand, and which of them only
// support another one. No DOM.

/** Left to right along the traffic. */
export const COLUMN_NAMES = ["DNS", "Edge", "Entry", "Compute", "Data & messaging", "Security & monitoring"];
export const ROLES = Object.freeze({
  dns: { column: 0, tone: "entry" }, edge: { column: 1, tone: "entry" }, entry: { column: 2, tone: "service" }, compute: { column: 3, tone: "workload" },
  data: { column: 4, tone: "storage" }, message: { column: 4, tone: "config" }, support: { column: 5, tone: "access" }, other: { column: 5, tone: "other" },
});

const aws = (path) => `/aws-icons/Arch_${path.replace("/", "/32/Arch_")}_32.svg`;
const icon = (name) => `/icons/${name}.svg`;
const NET = "Networking-Content-Delivery";
const SEC = "Security-Identity";
const APP = "Application-Integration";

/** type → [role, name, picture] */
const KNOWN = {
  aws_route53_zone: ["dns", "Route 53 zone", aws(`${NET}/Amazon-Route-53`)], aws_route53_record: ["dns", "Route 53 record", aws(`${NET}/Amazon-Route-53`)],
  aws_cloudfront_distribution: ["edge", "CloudFront", aws(`${NET}/Amazon-CloudFront`)], aws_wafv2_web_acl: ["edge", "Web firewall (WAF)", aws(`${SEC}/AWS-WAF`)],
  aws_globalaccelerator_accelerator: ["edge", "Global Accelerator", aws(`${NET}/AWS-Global-Accelerator`)],
  aws_lb: ["entry", "Load balancer", aws(`${NET}/Elastic-Load-Balancing`)], aws_alb: ["entry", "Load balancer", aws(`${NET}/Elastic-Load-Balancing`)], aws_elb: ["entry", "Load balancer", aws(`${NET}/Elastic-Load-Balancing`)],
  aws_apigatewayv2_api: ["entry", "API Gateway", aws(`${NET}/Amazon-API-Gateway`)], aws_api_gateway_rest_api: ["entry", "API Gateway", aws(`${NET}/Amazon-API-Gateway`)],
  aws_appsync_graphql_api: ["entry", "AppSync", aws(`${APP}/AWS-AppSync`)], aws_ec2_transit_gateway: ["entry", "Transit Gateway", aws(`${NET}/AWS-Transit-Gateway`)],
  aws_vpn_gateway: ["entry", "VPN gateway", aws(`${NET}/AWS-Site-to-Site-VPN`)], aws_customer_gateway: ["entry", "Customer gateway", aws(`${NET}/AWS-Site-to-Site-VPN`)],
  aws_vpn_connection: ["entry", "Site-to-Site VPN", aws(`${NET}/AWS-Site-to-Site-VPN`)],
  aws_instance: ["compute", "EC2 instance", aws("Compute/Amazon-EC2")], aws_spot_instance_request: ["compute", "EC2 spot instance", aws("Compute/Amazon-EC2")],
  aws_autoscaling_group: ["compute", "Auto Scaling group", aws("Compute/Amazon-EC2-Auto-Scaling")], aws_lambda_function: ["compute", "Lambda function", aws("Compute/AWS-Lambda")],
  aws_ecs_service: ["compute", "ECS service", aws("Containers/Amazon-Elastic-Container-Service")], aws_eks_cluster: ["compute", "EKS cluster", aws("Containers/Amazon-Elastic-Kubernetes-Service")],
  aws_eks_node_group: ["compute", "EKS nodes", aws("Compute/Amazon-EC2-Auto-Scaling")], aws_eks_fargate_profile: ["compute", "EKS on Fargate", aws("Containers/AWS-Fargate")],
  aws_apprunner_service: ["compute", "App Runner", aws("Compute/AWS-App-Runner")], aws_elastic_beanstalk_environment: ["compute", "Elastic Beanstalk", aws("Compute/AWS-Elastic-Beanstalk")],
  aws_batch_job_definition: ["compute", "Batch job", aws("Compute/AWS-Batch")], aws_sfn_state_machine: ["compute", "Step Functions", aws(`${APP}/AWS-Step-Functions`)],
  aws_lightsail_instance: ["compute", "Lightsail", aws("Compute/Amazon-Lightsail")], aws_codebuild_project: ["compute", "CodeBuild", aws("Developer-Tools/AWS-CodeBuild")],
  aws_codepipeline: ["compute", "CodePipeline", aws("Developer-Tools/AWS-CodePipeline")], aws_glue_job: ["compute", "Glue job", aws("Analytics/AWS-Glue")],
  aws_db_instance: ["data", "RDS database", aws("Databases/Amazon-RDS")], aws_rds_cluster: ["data", "Aurora cluster", aws("Databases/Amazon-Aurora")],
  aws_dynamodb_table: ["data", "DynamoDB table", aws("Databases/Amazon-DynamoDB")], aws_elasticache_cluster: ["data", "ElastiCache", aws("Databases/Amazon-ElastiCache")],
  aws_elasticache_replication_group: ["data", "ElastiCache", aws("Databases/Amazon-ElastiCache")], aws_elasticache_serverless_cache: ["data", "ElastiCache", aws("Databases/Amazon-ElastiCache")],
  aws_docdb_cluster: ["data", "DocumentDB", aws("Databases/Amazon-DocumentDB")], aws_neptune_cluster: ["data", "Neptune", aws("Databases/Amazon-Neptune")],
  aws_memorydb_cluster: ["data", "MemoryDB", aws("Databases/Amazon-MemoryDB")], aws_redshift_cluster: ["data", "Redshift", aws("Analytics/Amazon-Redshift")],
  aws_opensearch_domain: ["data", "OpenSearch", aws("Analytics/Amazon-OpenSearch-Service")], aws_elasticsearch_domain: ["data", "Elasticsearch", aws("Analytics/Amazon-OpenSearch-Service")],
  aws_s3_bucket: ["data", "S3 bucket", aws("Storage/Amazon-Simple-Storage-Service")], aws_efs_file_system: ["data", "EFS file system", aws("Storage/Amazon-EFS")],
  aws_ebs_volume: ["data", "EBS volume", aws("Storage/Amazon-Elastic-Block-Store")], aws_fsx_lustre_file_system: ["data", "FSx", aws("Storage/Amazon-FSx")],
  aws_ecr_repository: ["data", "ECR images", aws("Containers/Amazon-Elastic-Container-Registry")], aws_backup_vault: ["data", "Backup vault", aws("Storage/AWS-Backup")],
  aws_athena_workgroup: ["data", "Athena", aws("Analytics/Amazon-Athena")],
  aws_sqs_queue: ["message", "SQS queue", aws(`${APP}/Amazon-Simple-Queue-Service`)], aws_sns_topic: ["message", "SNS topic", aws(`${APP}/Amazon-Simple-Notification-Service`)],
  aws_kinesis_stream: ["message", "Kinesis stream", aws("Analytics/Amazon-Kinesis-Data-Streams")], aws_kinesis_firehose_delivery_stream: ["message", "Data Firehose", aws("Analytics/Amazon-Data-Firehose")],
  aws_msk_cluster: ["message", "Kafka (MSK)", aws("Analytics/Amazon-Managed-Streaming-for-Apache-Kafka")], aws_mq_broker: ["message", "Amazon MQ", aws(`${APP}/Amazon-MQ`)],
  aws_cloudwatch_event_bus: ["message", "Event bus", aws(`${APP}/Amazon-EventBridge`)], aws_cloudwatch_event_rule: ["message", "EventBridge rule", aws(`${APP}/Amazon-EventBridge`)],
  aws_scheduler_schedule: ["message", "EventBridge schedule", aws(`${APP}/Amazon-EventBridge`)],
  aws_secretsmanager_secret: ["support", "Secret", aws(`${SEC}/AWS-Secrets-Manager`)], aws_ssm_parameter: ["support", "SSM parameter", aws("Management-Tools/AWS-Systems-Manager")],
  aws_kms_key: ["support", "KMS key", aws(`${SEC}/AWS-Key-Management-Service`)], aws_cognito_user_pool: ["support", "Cognito users", aws(`${SEC}/Amazon-Cognito`)],
  aws_cloudtrail: ["support", "CloudTrail", aws("Management-Tools/AWS-CloudTrail")], aws_cloudwatch_dashboard: ["support", "CloudWatch dashboard", aws("Management-Tools/Amazon-CloudWatch")],
  aws_guardduty_detector: ["support", "GuardDuty", aws(`${SEC}/Amazon-GuardDuty`)], aws_iam_user: ["support", "IAM user", aws(`${SEC}/AWS-Identity-and-Access-Management`)],
  aws_ses_domain_identity: ["message", "SES email", aws("Business-Applications/Amazon-Simple-Email-Service")],

  helm_release: ["compute", "Helm release", icon("helm")],

  azurerm_dns_zone: ["dns", "DNS zone", icon("azure-dns")], azurerm_cdn_profile: ["edge", "CDN", icon("azure-cdn")], azurerm_cdn_frontdoor_profile: ["edge", "Front Door", icon("azure-frontdoor")],
  azurerm_application_gateway: ["entry", "Application Gateway", icon("azure-appgateway")], azurerm_lb: ["entry", "Load balancer", icon("azure-loadbalancer")],
  azurerm_api_management: ["entry", "API Management", icon("azure-api")],
  azurerm_linux_virtual_machine: ["compute", "Linux VM", icon("azure-vm")], azurerm_windows_virtual_machine: ["compute", "Windows VM", icon("azure-vm")], azurerm_virtual_machine: ["compute", "Virtual machine", icon("azure-vm")],
  azurerm_linux_virtual_machine_scale_set: ["compute", "VM scale set", icon("azure-vm")], azurerm_windows_virtual_machine_scale_set: ["compute", "VM scale set", icon("azure-vm")],
  azurerm_kubernetes_cluster: ["compute", "AKS cluster", icon("azure-aks")], azurerm_kubernetes_cluster_node_pool: ["compute", "AKS nodes", icon("azure-vm")],
  azurerm_linux_web_app: ["compute", "App Service", icon("azure-appservice")], azurerm_windows_web_app: ["compute", "App Service", icon("azure-appservice")], azurerm_app_service: ["compute", "App Service", icon("azure-appservice")],
  azurerm_linux_function_app: ["compute", "Function app", icon("azure-functions")], azurerm_windows_function_app: ["compute", "Function app", icon("azure-functions")], azurerm_function_app: ["compute", "Function app", icon("azure-functions")],
  azurerm_container_app: ["compute", "Container App", icon("azure-appservice")], azurerm_container_group: ["compute", "Container instance", icon("azure-appservice")], azurerm_data_factory: ["compute", "Data Factory", icon("azure-datafactory")],
  azurerm_mssql_database: ["data", "SQL database", icon("azure-sql")], azurerm_sql_database: ["data", "SQL database", icon("azure-sql")], azurerm_postgresql_flexible_server: ["data", "PostgreSQL", icon("azure-postgres")],
  azurerm_postgresql_server: ["data", "PostgreSQL", icon("azure-postgres")], azurerm_mysql_flexible_server: ["data", "MySQL", icon("azure-sql")], azurerm_cosmosdb_account: ["data", "Cosmos DB", icon("azure-cosmos")],
  azurerm_redis_cache: ["data", "Redis cache", icon("cache")], azurerm_storage_account: ["data", "Storage account", icon("azure-blob")], azurerm_container_registry: ["data", "Container registry", icon("azure-acr")],
  azurerm_synapse_workspace: ["data", "Synapse", icon("azure-synapse")],
  azurerm_servicebus_namespace: ["message", "Service Bus", icon("azure-servicebus")], azurerm_eventhub_namespace: ["message", "Event Hubs", icon("azure-eventhubs")], azurerm_eventgrid_topic: ["message", "Event Grid", icon("azure-eventgrid")],
  azurerm_key_vault: ["support", "Key Vault", icon("azure-keyvault")], azurerm_log_analytics_workspace: ["support", "Log Analytics", icon("azure-loganalytics")], azurerm_application_insights: ["support", "App Insights", icon("azure-monitor")],
  azurerm_cognitive_account: ["compute", "AI services", icon("azure-ai")],

  google_dns_managed_zone: ["dns", "Cloud DNS zone", icon("gcp-dns")], google_compute_security_policy: ["edge", "Cloud Armor", icon("gcp-cloudarmor")], google_compute_backend_bucket: ["edge", "Cloud CDN", icon("gcp-cdn")],
  google_compute_global_forwarding_rule: ["entry", "Load balancer", icon("gcp-lb")], google_compute_forwarding_rule: ["entry", "Load balancer", icon("gcp-lb")], google_api_gateway_gateway: ["entry", "API Gateway", icon("gcp-api")],
  google_compute_instance: ["compute", "VM instance", icon("gcp-compute")], google_compute_instance_group_manager: ["compute", "Instance group", icon("gcp-compute")], google_compute_region_instance_group_manager: ["compute", "Instance group", icon("gcp-compute")],
  google_container_cluster: ["compute", "GKE cluster", icon("gcp-gke")], google_container_node_pool: ["compute", "GKE nodes", icon("gcp-compute")], google_cloud_run_service: ["compute", "Cloud Run", icon("gcp-run")],
  google_cloud_run_v2_service: ["compute", "Cloud Run", icon("gcp-run")], google_cloud_run_v2_job: ["compute", "Cloud Run job", icon("gcp-run")], google_cloudfunctions_function: ["compute", "Cloud Function", icon("gcp-functions")],
  google_cloudfunctions2_function: ["compute", "Cloud Function", icon("gcp-functions")], google_dataflow_job: ["compute", "Dataflow job", icon("gcp-dataflow")], google_dataproc_cluster: ["compute", "Dataproc", icon("gcp-dataproc")],
  google_sql_database_instance: ["data", "Cloud SQL", icon("gcp-sql")], google_storage_bucket: ["data", "Storage bucket", icon("gcp-storage")], google_bigquery_dataset: ["data", "BigQuery", icon("gcp-bigquery")],
  google_firestore_database: ["data", "Firestore", icon("gcp-firestore")], google_spanner_instance: ["data", "Spanner", icon("gcp-spanner")], google_bigtable_instance: ["data", "Bigtable", icon("gcp-bigtable")],
  google_redis_instance: ["data", "Memorystore", icon("gcp-memorystore")], google_artifact_registry_repository: ["data", "Artifact Registry", icon("gcp-artifact")],
  google_pubsub_topic: ["message", "Pub/Sub topic", icon("gcp-pubsub")], google_cloud_tasks_queue: ["message", "Task queue", icon("gcp-tasks")], google_cloud_scheduler_job: ["message", "Scheduler job", icon("gcp-scheduler")],
  google_secret_manager_secret: ["support", "Secret", icon("gcp-secret")], google_kms_crypto_key: ["support", "KMS key", icon("gcp-kms")],
};

/** The networks a box is drawn for, and what only says where something stands. */
export const NETWORKS = { aws_vpc: "VPC", azurerm_virtual_network: "Virtual network", google_compute_network: "VPC network" };
export const SUBNETS = new Set(["aws_subnet", "azurerm_subnet", "google_compute_subnetwork"]);
export const SECURITY_GROUPS = new Set(["aws_security_group", "aws_default_security_group"]);
export const isPlace = (type) => type in NETWORKS || SUBNETS.has(type);

/** Folded, but what goes through them is an arrow: a listener between a load balancer and a service. */
const CONNECTORS = new Set([
  "aws_lb_listener", "aws_alb_listener", "aws_lb_listener_rule", "aws_alb_listener_rule", "aws_lb_target_group", "aws_alb_target_group", "aws_lb_target_group_attachment", "aws_alb_target_group_attachment", "aws_autoscaling_attachment", "aws_elb_attachment",
  "aws_launch_template", "aws_launch_configuration", "aws_ecs_task_definition", "aws_lambda_permission", "aws_lambda_event_source_mapping", "aws_lambda_alias", "aws_sns_topic_subscription", "aws_cloudwatch_event_target", "aws_s3_bucket_notification",
  "aws_apigatewayv2_integration", "aws_apigatewayv2_route", "aws_apigatewayv2_authorizer", "aws_api_gateway_integration", "aws_api_gateway_authorizer", "aws_wafv2_web_acl_association", "aws_volume_attachment", "aws_route53_record", "aws_cloudwatch_metric_alarm",
  "aws_secretsmanager_secret_version", "aws_appsync_datasource", "aws_pipes_pipe", "aws_kms_alias", "aws_cognito_user_pool_client", "aws_db_proxy", "aws_db_proxy_target",
  "azurerm_lb_backend_address_pool", "azurerm_lb_rule", "azurerm_network_interface", "azurerm_network_interface_backend_address_pool_association", "azurerm_storage_container", "azurerm_mssql_server", "azurerm_sql_server", "azurerm_postgresql_flexible_server_database", "azurerm_mysql_flexible_database",
  "azurerm_cosmosdb_sql_database", "azurerm_servicebus_queue", "azurerm_servicebus_topic", "azurerm_eventhub", "azurerm_key_vault_secret", "azurerm_private_endpoint", "azurerm_dns_a_record", "azurerm_dns_cname_record", "azurerm_cdn_frontdoor_origin", "azurerm_cdn_endpoint",
  "google_compute_url_map", "google_compute_target_http_proxy", "google_compute_target_https_proxy", "google_compute_backend_service", "google_compute_region_backend_service", "google_compute_region_network_endpoint_group", "google_compute_target_pool", "google_compute_instance_template",
  "google_pubsub_subscription", "google_sql_database", "google_dns_record_set", "google_secret_manager_secret_version", "google_bigquery_table", "google_vpc_access_connector", "google_eventarc_trigger", "google_api_gateway_api_config", "google_api_gateway_api", "google_storage_notification",
]);
/** The same for rights: a role with a policy that names a bucket is an arrow to that bucket. */
const RIGHTS = /^(?:aws_iam_(?:role|policy|role_policy|role_policy_attachment|policy_attachment|instance_profile|policy_document|user_policy|user_policy_attachment)|aws_sqs_queue_policy|aws_sns_topic_policy|azurerm_role_assignment|azurerm_user_assigned_identity|google_service_account|google_.*_iam_(?:member|binding|policy))$/;
/** Settings of something else: never a card, and nothing goes through them. */
const SETTINGS = /^(?:aws_s3_bucket_.*|aws_cloudwatch_log_.*|aws_route(?:_table.*)?|aws_main_route_table_association|aws_internet_gateway.*|aws_egress_only_internet_gateway|aws_nat_gateway|aws_eip.*|aws_network_acl.*|aws_network_interface.*|aws_vpc_.*|aws_vpn_gateway_.*|aws_vpn_connection_route|aws_default_.*|aws_acm_.*|aws_key_pair|aws_.*_(?:subnet_group|parameter_group|option_group|cluster_instance)|aws_ecs_cluster.*|aws_appautoscaling_.*|aws_autoscaling_(?:policy|schedule|notification|lifecycle_hook)|aws_efs_(?:mount_target|access_point|backup_policy)|aws_cloudfront_(?:origin.*|cache_policy|function|key.*|response.*)|aws_apigatewayv2_.*|aws_api_gateway_.*|aws_cognito_.*|aws_route53_.*|aws_security_group_rule|aws_ecr_.*|aws_eks_.*|aws_lambda_.*|aws_wafv2_.*|aws_iam_.*|aws_ec2_.*|aws_kms_.*|aws_secretsmanager_.*|aws_dynamodb_table_item|aws_flow_log|aws_service_discovery_.*|azurerm_resource_group|azurerm_network_security_.*|azurerm_.*_association|azurerm_public_ip|azurerm_route.*|azurerm_nat_gateway.*|azurerm_service_plan|azurerm_app_service_plan|azurerm_container_app_environment.*|azurerm_monitor_.*|azurerm_.*_(?:firewall_rule|access_policy|diagnostic_setting|extension|probe|rule|link|peering|configuration)|azurerm_private_dns_.*|google_compute_(?:firewall|router.*|address|global_address|health_check.*|http_health_check|managed_ssl_certificate|ssl_certificate|autoscaler|disk|route|network_peering.*|shared_vpc.*)|google_project.*|google_service_networking_connection|google_sql_user|google_kms_key_ring|google_api_gateway_.*|google_storage_bucket_object|google_monitoring_.*|random_.*|null_resource|terraform_data|time_.*|local_.*|tls_.*|template_.*|archive_.*|.*_(?:attachment|association|membership|validation))$/;

/** Modules from the registry that stand for one thing: "terraform-aws-modules/rds/aws" is drawn as an RDS database. */
const MODULES = [
  [/\bvpc\/aws|\bvpc\b.*aws/, "aws_vpc"], [/network\/google/, "google_compute_network"], [/(?:network|vnet|avm-res-network-virtualnetwork)\/azurerm/i, "azurerm_virtual_network"],
  [/security-group\/aws/, "aws_security_group"], [/eks\/aws/, "aws_eks_cluster"], [/rds-aurora\/aws/, "aws_rds_cluster"], [/rds\/aws/, "aws_db_instance"], [/ecs\/aws/, "aws_ecs_service"], [/lambda\/aws/, "aws_lambda_function"], [/(?:alb|elb)\/aws/, "aws_lb"],
  [/s3-bucket\/aws/, "aws_s3_bucket"], [/cloudfront\/aws/, "aws_cloudfront_distribution"], [/apigateway-v2\/aws/, "aws_apigatewayv2_api"], [/dynamodb-table\/aws/, "aws_dynamodb_table"], [/sqs\/aws/, "aws_sqs_queue"], [/sns\/aws/, "aws_sns_topic"], [/ec2-instance\/aws/, "aws_instance"],
  [/autoscaling\/aws/, "aws_autoscaling_group"], [/elasticache\/aws/, "aws_elasticache_replication_group"], [/ecr\/aws/, "aws_ecr_repository"], [/msk-kafka-cluster\/aws/, "aws_msk_cluster"], [/eventbridge\/aws/, "aws_cloudwatch_event_bus"], [/iam\/aws/, "aws_iam_role"], [/kms\/aws/, "aws_kms_key"],
  [/kubernetes-engine\/google/, "google_container_cluster"], [/sql-db\/google/, "google_sql_database_instance"], [/cloud-storage\/google/, "google_storage_bucket"], [/pubsub\/google/, "google_pubsub_topic"], [/aks\/azurerm/, "azurerm_kubernetes_cluster"],
];
/** The resource type a module stands for, or "" for one that can hold anything. */
export const moduleType = (source) => (/^(?:\.|git::|https?:)/.test(String(source)) ? "" : MODULES.find(([pattern]) => pattern.test(String(source)))?.[1] || "");

/** Where a module of your own stands, going by its name; most of them run something. */
export function moduleRole(name) {
  const has = (words) => new RegExp(`(?:^|[^a-z0-9])(?:${words})(?:$|[^a-z0-9])`, "i").test(name);
  return has("dns|route53") ? "dns" : has("cdn|cloudfront|waf") ? "edge" : has("alb|nlb|elb|lb|load-?balancer|ingress|gateway") ? "entry"
    : has("db|rds|databases?|aurora|postgres(?:ql)?|mysql|redis|cache|elasticache|s3|storage|buckets?|dynamodb|sql") ? "data" : has("sqs|sns|queues?|events?|kafka|pubsub") ? "message"
      : has("iam|kms|secrets?|monitoring|logging|logs|security") ? "support" : "compute";
}

const ABBREVIATIONS = new Set("api ec2 vpc vpn dns cdn iam kms sql db ssm sns sqs ebs efs s3 emr dms fsx mq ses waf acm ram iot ip id ai ml ecs eks ecr".split(" "));
/** "aws_media_store_container" → "Media store container". */
function readable(type) {
  const words = type.split("_").slice(1).flatMap((word) => (word === "lb" ? ["load", "balancer"] : [word])).map((word) => (ABBREVIATIONS.has(word) ? word.toUpperCase() : word));
  const text = words.join(" ") || type;
  return text[0].toUpperCase() + text.slice(1);
}

/** `{ role, label, icon, fold }`: fold is "" for a card, else "place", "group", "connector", "rights" or "settings". */
export function describeType(type) {
  const known = KNOWN[type];
  const fold = isPlace(type) ? "place" : SECURITY_GROUPS.has(type) ? "group" : CONNECTORS.has(type) ? "connector" : RIGHTS.test(type) ? "rights" : !known && SETTINGS.test(type) ? "settings" : "";
  return { role: known?.[0] || "other", label: known?.[1] || NETWORKS[type] || readable(type), icon: known?.[2] || "", fold };
}

export const PROVIDERS = { aws: "AWS", azurerm: "Azure", google: "Google Cloud", kubernetes: "Kubernetes", helm: "Helm", cloudflare: "Cloudflare", digitalocean: "DigitalOcean", github: "GitHub", datadog: "Datadog", hcloud: "Hetzner Cloud" };
export const PROVIDER_ICONS = { aws: "/aws-icons/branding/aws-cloud-logo.svg", azurerm: "/icons/azure.svg", google: "/icons/gcp.svg" };
export const providerOf = (type) => { const id = type.split("_")[0]; return { "google-beta": "google", azuread: "azurerm", azapi: "azurerm" }[id] || id; };

/**
 * References whose arrow goes the other way than the reference itself: a listener names its load balancer, but the traffic goes
 * from the balancer to the listener. [type, attribute path]
 */
const REVERSED = [
  [/^aws_a?lb_listener$/, /^load_balancer_arn$/], [/^aws_a?lb_listener_rule$/, /^listener_arn$/], [/^aws_ecs_service$|^module$/, /(?:^|\.)target_group_arns?$/], [/^aws_autoscaling_group$/, /^(?:target_group_arns|load_balancers)$/],
  [/^aws_a?lb_target_group_attachment$/, /^target_group_arn$/], [/^aws_autoscaling_attachment$/, /^(?:lb_target_group_arn|alb_target_group_arn|elb)$/], [/^aws_elb_attachment$/, /^elb$/], [/^aws_lambda_permission$/, /^source_arn$/],
  [/^aws_lambda_event_source_mapping$/, /^event_source_arn$/], [/^aws_sns_topic_subscription$/, /^topic_arn$/], [/^aws_cloudwatch_event_target$/, /^(?:rule|event_bus_name)$/], [/^aws_cloudwatch_event_rule$/, /^event_bus_name$/],
  [/^aws_s3_bucket_notification$/, /^bucket$/], [/^aws_apigatewayv2_(?:integration|route|authorizer)$/, /^api_id$/], [/^aws_api_gateway_(?:integration|authorizer)$/, /^rest_api_id$/], [/./, /^web_acl_(?:id|arn)$/], [/^aws_volume_attachment$/, /^instance_id$/],
  [/^aws_route53_record$/, /^zone_id$/], [/^aws_cloudwatch_metric_alarm$/, /^dimensions$|^metric_query/], [/^aws_iam_(?:role_policy|role_policy_attachment|policy_attachment)$/, /^roles?$/], [/^aws_iam_user_policy/, /^user$/], [/^aws_eks_/, /^cluster_name$/],
  [/^aws_(?:sqs_queue|sns_topic)_policy$/, /./], [/^aws_appsync_datasource$/, /^api_id$/], [/^aws_db_proxy_target$/, /^db_proxy_name$/],
  [/^azurerm_role_assignment$/, /^principal_id$/], [/^azurerm_lb_backend_address_pool$/, /^loadbalancer_id$/], [/^azurerm_lb_rule$/, /^loadbalancer_id$/], [/backend_address_pool_association$/, /^backend_address_pool_id$/],
  [/^azurerm_kubernetes_cluster_node_pool$/, /^kubernetes_cluster_id$/], [/^azurerm_dns_.*_record$/, /^zone_name$/], [/^azurerm_cdn_/, /^(?:profile_name|cdn_frontdoor_origin_group_id)$/],
  [/^google_.*_iam_/, /^members?$/], [/^google_pubsub_subscription$/, /^topic$/], [/^google_container_node_pool$/, /^cluster$/], [/^google_dns_record_set$/, /^managed_zone$/], [/^google_compute_backend_service$/, /^security_policy$/], [/^google_eventarc_trigger$/, /^transport/],
];
export const isReversed = (type, path) => REVERSED.some(([types, paths]) => types.test(type) && paths.test(path));
/** Attributes that say where something stands or how it is run, not what it talks to. */
export const isAside = (path) => /(?:^|\.)(?:tags|tags_all|labels|depends_on|provider|providers|lifecycle|count|for_each|resource_group_name|resource_group_id|location|region|zone|vpc_id|vpc_config|network|subnetwork|network_configuration|subnet\w*|virtual_network\w*|availability_zones?|security_groups?|security_group_ids?|vpc_security_group_ids|source_security_group_id|referenced_security_group_id|service_plan_id|cluster|replace_triggered_by|assume_role_policy)(?:\.|$)/.test(path);
