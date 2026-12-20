// Offline CloudFormation generator. No AWS calls.
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const Resources = {},
  Outputs = {};
const ref = (Ref) => ({ Ref }),
  att = (name, key) => ({ "Fn::GetAtt": [name, key] }),
  sub = (value) => ({ "Fn::Sub": value });
const add = (name, type, Properties, extra = {}) => {
  assert(!Resources[name]);
  Resources[name] = { Type: "AWS::" + type, Properties, ...extra };
  return ref(name);
};
const output = (name, Value, extra = {}) =>
  (Outputs[name] = { Value, ...extra });
const service = (name, type, props, extra = {}) =>
  add(name, type, props, { Condition: "Deploy", ...extra });
const Parameters = {
  ...Object.fromEntries(
    ["QdrantUrl"].map((k) => [k, { Type: "String", Default: "" }]),
  ),
  QdrantCollection: { Type: "String", Default: "accesspilot_knowledge" },
  ImageTag: {
    Type: "String",
    Default: "",
    AllowedPattern: "^([a-zA-Z0-9][a-zA-Z0-9_.-]{0,126})?$",
  },
  SecretArn: { Type: "String", Default: "" },
  WebOrigin: { Type: "String", Default: "" },
  ScanHosts: { Type: "String", Default: "example.com,www.w3.org" },
  Model: { Type: "String", Default: "gemini-3.5-flash-lite" },
  CrossSite: {
    Type: "String",
    Default: "true",
    AllowedValues: ["true", "false"],
  },
};
const eq = (a, b) => ({ "Fn::Equals": [a, b] });
const present = (name) => ({ "Fn::Not": [eq(ref(name), "")] });
const Conditions = { Deploy: present("ImageTag") };
const Rules = {
  DeploymentSettings: {
    RuleCondition: present("ImageTag"),
    Assertions: [
      {
        Assert: {
          "Fn::And": [
            present("SecretArn"),
            present("WebOrigin"),
            present("ScanHosts"),
            present("QdrantUrl"),
          ],
        },
        AssertDescription:
          "Set secret ARN, origin, scan hosts, and Qdrant parameters.",
      },
    ],
  },
};
const repo = add("Images", "ECR::Repository", {
  ImageTagMutability: "IMMUTABLE",
  ImageScanningConfiguration: { ScanOnPush: true },
  EncryptionConfiguration: { EncryptionType: "AES256" },
});
output("Registry", att("Images", "RepositoryUri"));
const VpcId = add("Network", "EC2::VPC", {
  CidrBlock: "10.82.0.0/16",
  EnableDnsHostnames: true,
  EnableDnsSupport: true,
});
const GatewayId = add("Internet", "EC2::InternetGateway", {});
add("Attachment", "EC2::VPCGatewayAttachment", {
  VpcId,
  InternetGatewayId: GatewayId,
});
const subnet = (name, index, zone) =>
  add(name, "EC2::Subnet", {
    VpcId,
    CidrBlock: "10.82." + index + ".0/24",
    AvailabilityZone: { "Fn::Select": [zone, { "Fn::GetAZs": "" }] },
  });
const edge = subnet("Edge", 0, 0),
  privateIds = [subnet("PrivateA", 1, 0), subnet("PrivateB", 2, 1)];
const ip = add(
  "StaticIP",
  "EC2::EIP",
  { Domain: "vpc" },
  { DependsOn: "Attachment" },
);
output("AtlasAllowlistIP", ip);
const NatGatewayId = add("Nat", "EC2::NatGateway", {
  AllocationId: att("StaticIP", "AllocationId"),
  SubnetId: edge,
});
for (const [name, targets, hop] of [
  ["External", [edge], { GatewayId }],
  ["Private", privateIds, { NatGatewayId }],
]) {
  const RouteTableId = add(name + "Routes", "EC2::RouteTable", { VpcId });
  add(
    name + "Default",
    "EC2::Route",
    { RouteTableId, DestinationCidrBlock: "0.0.0.0/0", ...hop },
    { DependsOn: "Attachment" },
  );
  targets.forEach((SubnetId, i) =>
    add(name + "Association" + i, "EC2::SubnetRouteTableAssociation", {
      RouteTableId,
      SubnetId,
    }),
  );
}
const tcp = (FromPort, ToPort = FromPort) => ({
  IpProtocol: "tcp",
  FromPort,
  ToPort,
});
const sg = (name, SecurityGroupEgress) =>
  service(name, "EC2::SecurityGroup", {
    VpcId,
    GroupDescription: name,
    SecurityGroupEgress,
  });
const task = sg(
  "Tasks",
  [443, 6333, 27017].map((p) => ({
    ...tcp(p, p),
    CidrIp: "0.0.0.0/0",
  })),
);
const lb = sg("Balancer", [{ ...tcp(4000), DestinationSecurityGroupId: task }]);
const link = sg("GatewayLink", [
  { ...tcp(80), DestinationSecurityGroupId: lb },
]);
for (const [name, GroupId, SourceSecurityGroupId, p] of [
  ["TaskFromLB", task, lb, 4000],
  ["LBFromLink", lb, link, 80],
]) {
  service(name, "EC2::SecurityGroupIngress", {
    GroupId,
    SourceSecurityGroupId,
    ...tcp(p),
  });
}
const LoadBalancerArn = service("ALB", "ElasticLoadBalancingV2::LoadBalancer", {
  Type: "application",
  Scheme: "internal",
  Subnets: privateIds,
  SecurityGroups: [lb],
});
const TargetGroupArn = service(
  "Targets",
  "ElasticLoadBalancingV2::TargetGroup",
  {
    VpcId,
    Protocol: "HTTP",
    Port: 4000,
    TargetType: "ip",
    HealthCheckPath: "/health",
    HealthCheckIntervalSeconds: 20,
    HealthyThresholdCount: 2,
    TargetGroupAttributes: [
      { Key: "deregistration_delay.timeout_seconds", Value: "30" },
    ],
  },
);
const listener = service("Listener", "ElasticLoadBalancingV2::Listener", {
  LoadBalancerArn,
  Port: 80,
  Protocol: "HTTP",
  DefaultActions: [{ Type: "forward", TargetGroupArn }],
});
const ApiId = service("HttpApi", "ApiGatewayV2::Api", {
  Name: ref("AWS::StackName"),
  ProtocolType: "HTTP",
});
const ConnectionId = service("Link", "ApiGatewayV2::VpcLink", {
  Name: ref("AWS::StackName"),
  SecurityGroupIds: [link],
  SubnetIds: privateIds,
});
const integration = service("Proxy", "ApiGatewayV2::Integration", {
  ApiId,
  IntegrationType: "HTTP_PROXY",
  IntegrationMethod: "ANY",
  ConnectionType: "VPC_LINK",
  ConnectionId,
  IntegrationUri: listener,
  PayloadFormatVersion: "1.0",
  TimeoutInMillis: 29000,
  RequestParameters: {
    "overwrite:path": "$request.path",
    "overwrite:header.x-ap-client": "$context.identity.sourceIp",
  },
});
service("Route", "ApiGatewayV2::Route", {
  ApiId,
  RouteKey: "$default",
  Target: { "Fn::Join": ["/", ["integrations", integration]] },
});
service(
  "Stage",
  "ApiGatewayV2::Stage",
  {
    ApiId,
    StageName: "$default",
    AutoDeploy: true,
    DefaultRouteSettings: { ThrottlingBurstLimit: 30, ThrottlingRateLimit: 15 },
  },
  { DependsOn: "Route" },
);
output("ApiEndpoint", att("HttpApi", "ApiEndpoint"), { Condition: "Deploy" });
const logs = service("Logs", "Logs::LogGroup", { RetentionInDays: 14 });
const allow = (Action, Resource) => ({ Effect: "Allow", Action, Resource });
service("Execution", "IAM::Role", {
  AssumeRolePolicyDocument: {
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Allow",
        Principal: { Service: "ecs-tasks.amazonaws.com" },
        Action: "sts:AssumeRole",
        Condition: {
          StringEquals: { "aws:SourceAccount": ref("AWS::AccountId") },
        },
      },
    ],
  },
  Policies: [
    {
      PolicyName: "LaunchOnly",
      PolicyDocument: {
        Version: "2012-10-17",
        Statement: [
          allow("ecr:GetAuthorizationToken", "*"),
          allow(
            [
              "ecr:BatchCheckLayerAvailability",
              "ecr:GetDownloadUrlForLayer",
              "ecr:BatchGetImage",
            ],
            att("Images", "Arn"),
          ),
          allow(
            ["logs:CreateLogStream", "logs:PutLogEvents"],
            att("Logs", "Arn"),
          ),
          allow("secretsmanager:GetSecretValue", ref("SecretArn")),
        ],
      },
    },
  ],
});
const Cluster = service("Cluster", "ECS::Cluster", {});
const vars = {
  QDRANT_VECTOR_SIZE: "1536",
  QDRANT_DISTANCE: "Cosine",
  QDRANT_URL: ref("QdrantUrl"),
  QDRANT_COLLECTION: ref("QdrantCollection"),
  NODE_ENV: "production",
  PORT: "4000",
  API_GATEWAY: "true",
  CROSS_SITE_COOKIE: ref("CrossSite"),
  ORIGIN: ref("WebOrigin"),
  SCAN_HOSTS: ref("ScanHosts"),
  GEMINI_MODEL: ref("Model"),
};
const TaskDefinition = service("Task", "ECS::TaskDefinition", {
  Cpu: "1024",
  Memory: "2048",
  NetworkMode: "awsvpc",
  RequiresCompatibilities: ["FARGATE"],
  ExecutionRoleArn: att("Execution", "Arn"),
  RuntimePlatform: {
    CpuArchitecture: "X86_64",
    OperatingSystemFamily: "LINUX",
  },
  ContainerDefinitions: [
    {
      Name: "api",
      Essential: true,
      Image: sub("${Images.RepositoryUri}:${ImageTag}"),
      PortMappings: [{ ContainerPort: 4000 }],
      StopTimeout: 120,
      Environment: Object.entries(vars).map(([Name, Value]) => ({
        Name,
        Value,
      })),
      Secrets: [
        "JWT_SECRET",
        "MONGODB_URI",
        "QDRANT_API_KEY",
        "GEMINI_API_KEY",
      ].map((Name) => ({
        Name,
        ValueFrom: sub("${SecretArn}:" + Name + "::"),
      })),
      HealthCheck: {
        Command: ["CMD", "node", "server/health.js"],
        Interval: 30,
        StartPeriod: 60,
        Retries: 3,
        Timeout: 5,
      },
      LogConfiguration: {
        LogDriver: "awslogs",
        Options: {
          "awslogs-region": ref("AWS::Region"),
          "awslogs-group": logs,
          "awslogs-stream-prefix": "api",
        },
      },
    },
  ],
});
service(
  "Backend",
  "ECS::Service",
  {
    Cluster,
    TaskDefinition,
    LaunchType: "FARGATE",
    PlatformVersion: "LATEST",
    DesiredCount: 1,
    HealthCheckGracePeriodSeconds: 90,
    DeploymentConfiguration: {
      DeploymentCircuitBreaker: { Enable: true, Rollback: true },
      MinimumHealthyPercent: 100,
      MaximumPercent: 200,
    },
    NetworkConfiguration: {
      AwsvpcConfiguration: {
        AssignPublicIp: "DISABLED",
        SecurityGroups: [task],
        Subnets: privateIds,
      },
    },
    LoadBalancers: [
      { ContainerName: "api", ContainerPort: 4000, TargetGroupArn },
    ],
  },
  {
    DependsOn: [
      "Listener",
      "TaskFromLB",
      "PrivateDefault",
      "PrivateAssociation0",
      "PrivateAssociation1",
      "ExternalDefault",
      "ExternalAssociation0",
    ],
  },
);
output("LogGroup", logs, { Condition: "Deploy" });
const template = {
  AWSTemplateFormatVersion: "2010-09-09",
  Parameters,
  Conditions,
  Rules,
  Resources,
  Outputs,
};
const json = JSON.stringify(template, null, 2);
for (const [, key] of json.matchAll(
  /"(?:Ref|Fn::GetAtt)":\s*(?:\[\s*)?"([^"]+)"/g,
))
  assert(Resources[key] || Parameters[key] || key.startsWith("AWS::"), key);
for (const resource of Object.values(Resources))
  for (const key of [resource.DependsOn || []].flat()) assert(Resources[key]);
assert(Buffer.byteLength(json) < 51200);
writeFileSync(new URL("./stack.json", import.meta.url), json + "\n");
console.log(
  Object.keys(Resources).length,
  "resources defined. No AWS requests.",
);
