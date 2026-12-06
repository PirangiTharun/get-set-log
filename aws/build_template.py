"""Build the self-contained CloudFormation template downloadable in Settings."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def ref(name):
    return {"Ref": name}


def sub(value):
    return {"Fn::Sub": value}


def attr(resource, attribute):
    return {"Fn::GetAtt": [resource, attribute]}


def resource(kind, **props):
    return {"Type": "AWS::" + kind, "Properties": props}


stack_id = {"Fn::Select": [2, {"Fn::Split": ["/", ref("AWS::StackId")]}]}
unique_name = {"Fn::Join": ["", ["setform-", stack_id]]}
site_url = {"Fn::Sub": "${SiteOrigin}${SitePath}"}
log_name = {"Fn::Join": ["", ["/aws/lambda/", unique_name]]}
domain_url = sub("https://${Domain}.auth.${AWS::Region}.amazoncognito.com")
site_origin, site_path = sys.argv[1:] or ["https://setform-training-journal-tharun.twiggyhazel8.chatgpt.site", "/"]
r = {}
r["Workouts"] = resource("DynamoDB::Table", BillingMode="PAY_PER_REQUEST",
    AttributeDefinitions=[{"AttributeName": name, "AttributeType": "S"} for name in ["owner", "id"]],
    KeySchema=[{"AttributeName": "owner", "KeyType": "HASH"}, {"AttributeName": "id", "KeyType": "RANGE"}],
    OnDemandThroughput={"MaxReadRequestUnits": 20, "MaxWriteRequestUnits": 40})
r["Workouts"].update(DeletionPolicy="Retain", UpdateReplacePolicy="Retain")
r["Pool"] = resource("Cognito::UserPool", UserPoolName=unique_name, UserPoolTier="LITE",
    AdminCreateUserConfig={"AllowAdminCreateUserOnly": True}, UsernameAttributes=["email"],
    UsernameConfiguration={"CaseSensitive": False}, AutoVerifiedAttributes=["email"],
    Policies={"PasswordPolicy": {"MinimumLength": 12, "RequireNumbers": True, "RequireSymbols": True,
        "RequireUppercase": True, "RequireLowercase": True, "TemporaryPasswordValidityDays": 7}},
    AccountRecoverySetting={"RecoveryMechanisms": [{"Name": "verified_email", "Priority": 1}]})
r["Domain"] = resource("Cognito::UserPoolDomain", Domain=unique_name, UserPoolId=ref("Pool"))
r["Client"] = resource("Cognito::UserPoolClient", UserPoolId=ref("Pool"), ClientName="Setform journal",
    GenerateSecret=False, AllowedOAuthFlowsUserPoolClient=True, AllowedOAuthFlows=["code"],
    AllowedOAuthScopes=["openid"], SupportedIdentityProviders=["COGNITO"],
    PreventUserExistenceErrors="ENABLED", EnableTokenRevocation=True,
    CallbackURLs=[site_url], LogoutURLs=[site_url], AccessTokenValidity=60,
    IdTokenValidity=60, RefreshTokenValidity=7, TokenValidityUnits={"AccessToken":"minutes","IdToken":"minutes","RefreshToken":"days"})
r["Owner"] = resource("Cognito::UserPoolUser", UserPoolId=ref("Pool"), Username=ref("OwnerEmail"),
    DesiredDeliveryMediums=["EMAIL"], UserAttributes=[{"Name":"email","Value":ref("OwnerEmail")},{"Name":"email_verified","Value":"true"}])
r["Logs"] = resource("Logs::LogGroup", LogGroupName=log_name, RetentionInDays=7)
r["FunctionRole"] = resource("IAM::Role", AssumeRolePolicyDocument={"Version":"2012-10-17","Statement":[
    {"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]},
    Policies=[{"PolicyName":"WorkoutAccess","PolicyDocument":{"Version":"2012-10-17","Statement":[
        {"Effect":"Allow","Action":["dynamodb:GetItem","dynamodb:PutItem","dynamodb:Query"],"Resource":attr("Workouts","Arn")},
        {"Effect":"Allow","Action":["logs:CreateLogStream","logs:PutLogEvents"],"Resource":attr("Logs","Arn")}]}}])
r["Function"] = resource("Lambda::Function", FunctionName=unique_name, Handler="index.handler",
    Runtime="python3.13", Timeout=6, MemorySize=128, Role=attr("FunctionRole","Arn"),
    Environment={"Variables":{"TABLE_NAME":ref("Workouts")}}, Code={"ZipFile":(ROOT/"aws/handler.py").read_text(encoding="utf-8")})
r["Api"] = resource("ApiGatewayV2::Api", Name=unique_name, ProtocolType="HTTP",
    CorsConfiguration={"AllowOrigins":[ref("SiteOrigin")],"AllowMethods":["GET","PUT","OPTIONS"],
                       "AllowHeaders":["authorization","content-type"],"MaxAge":600})
r["Authorizer"] = resource("ApiGatewayV2::Authorizer", ApiId=ref("Api"), AuthorizerType="JWT",
    Name="PrivateJournal", IdentitySource=["$request.header.Authorization"],
    JwtConfiguration={"Issuer":sub("https://cognito-idp.${AWS::Region}.amazonaws.com/${Pool}"),"Audience":[ref("Client")]})
r["Integration"] = resource("ApiGatewayV2::Integration", ApiId=ref("Api"), IntegrationType="AWS_PROXY",
    IntegrationUri=attr("Function","Arn"), PayloadFormatVersion="2.0", TimeoutInMillis=7000)
for name, route in [("Read","GET /workouts"),("Write","PUT /workouts/{id}"),
                    ("JournalRead","GET /workouts/journal"),("JournalWrite","PUT /workouts/journal/{id}")]:
    r[name+"Route"] = resource("ApiGatewayV2::Route", ApiId=ref("Api"), RouteKey=route,
        Target=sub("integrations/${Integration}"), AuthorizationType="JWT", AuthorizerId=ref("Authorizer"),
        AuthorizationScopes=["openid"])
r["Permission"] = resource("Lambda::Permission", FunctionName=ref("Function"), Action="lambda:InvokeFunction",
    Principal="apigateway.amazonaws.com", SourceAccount=ref("AWS::AccountId"),
    SourceArn=sub("arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/*/*/workouts*"))
r["Stage"] = resource("ApiGatewayV2::Stage", ApiId=ref("Api"), StageName="$default", AutoDeploy=True,
    DefaultRouteSettings={"ThrottlingRateLimit":2,"ThrottlingBurstLimit":5})
r["Stage"]["DependsOn"] = ["ReadRoute","WriteRoute","JournalReadRoute","JournalWriteRoute","Permission"]


def service_role(service, statements):
    return resource("IAM::Role", AssumeRolePolicyDocument={"Version":"2012-10-17","Statement":[
        {"Effect":"Allow","Principal":{"Service":service+".amazonaws.com"},"Action":"sts:AssumeRole"}]},
        Policies=[{"PolicyName":"ReportAccess","PolicyDocument":{"Version":"2012-10-17","Statement":statements}}])


r["ReportRole"] = service_role("lambda", [
    {"Effect":"Allow","Action":["dynamodb:GetItem","dynamodb:Query","dynamodb:PutItem","dynamodb:DeleteItem"],
     "Resource":attr("Workouts","Arn")},
    {"Effect":"Allow","Action":"cognito-idp:ListUsers","Resource":attr("Pool","Arn")},
    {"Effect":"Allow","Action":"bedrock:InvokeModel","Resource":[
        sub("arn:${AWS::Partition}:bedrock:${AWS::Region}:${AWS::AccountId}:inference-profile/apac.amazon.nova-lite-v1:0"),
        sub("arn:${AWS::Partition}:bedrock:ap-*::foundation-model/amazon.nova-lite-v1:0")]},
    {"Effect":"Allow","Action":["logs:CreateLogStream","logs:PutLogEvents"],"Resource":attr("Logs","Arn")}])
r["ReportFunction"] = resource("Lambda::Function", Handler="index.handler", Runtime="python3.13",
    Timeout=120, MemorySize=256, Role=attr("ReportRole","Arn"),
    LoggingConfig={"LogGroup":ref("Logs")},
    Environment={"Variables":{"TABLE_NAME":ref("Workouts"), "POOL_ID":ref("Pool")}},
    Code={"ZipFile":"\n\n".join((ROOT/"aws"/name).read_text(encoding="utf-8") for name in ("report_format.py","reports.py"))})
r["ScheduleRole"] = service_role("scheduler", [
    {"Effect":"Allow","Action":"lambda:InvokeFunction","Resource":attr("ReportFunction","Arn")}])
for period, expression in [("week","0 21 ? * SUN *"),("month","0 21 L * ? *"),("year","0 21 31 DEC ? *")]:
    r[period.title()+"Schedule"] = resource("Scheduler::Schedule", ScheduleExpression="cron("+expression+")",
        ScheduleExpressionTimezone="Asia/Kolkata", FlexibleTimeWindow={"Mode":"OFF"},
        Target={"Arn":attr("ReportFunction","Arn"),"RoleArn":attr("ScheduleRole","Arn"),
                "Input":json.dumps({"period":period,"scheduled":"<aws.scheduler.scheduled-time>"}),
                "RetryPolicy":{"MaximumEventAgeInSeconds":3600,"MaximumRetryAttempts":2}})
pause_topic = ref("BudgetPauseTopic")
r["BudgetPauseTopic"] = resource("SNS::Topic")
r["BudgetPausePolicy"] = resource("SNS::TopicPolicy", Topics=[pause_topic], PolicyDocument={
    "Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"budgets.amazonaws.com"},
        "Action":"sns:Publish","Resource":pause_topic,"Condition":{
            "StringEquals":{"aws:SourceAccount":ref("AWS::AccountId")},
            "ArnLike":{"aws:SourceArn":sub("arn:${AWS::Partition}:budgets::${AWS::AccountId}:*")}}}]})
r["BudgetPauseRole"] = resource("IAM::Role", AssumeRolePolicyDocument={"Version":"2012-10-17","Statement":[
    {"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]},
    ManagedPolicyArns=[sub("arn:${AWS::Partition}:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole")],
    Policies=[{"PolicyName":"PauseWorkoutFunction","PolicyDocument":{"Version":"2012-10-17","Statement":[
        {"Effect":"Allow","Action":"lambda:PutFunctionConcurrency","Resource":[attr("Function","Arn"),attr("ReportFunction","Arn")]}]}}])
r["BudgetPauseFunction"] = resource("Lambda::Function", Handler="index.handler", Runtime="python3.13",
    Timeout=10, MemorySize=128, Role=attr("BudgetPauseRole","Arn"),
    Environment={"Variables":{"WORKOUT_FUNCTION":ref("Function"),"REPORT_FUNCTION":ref("ReportFunction"),"BUDGET_TOPIC":pause_topic}},
    Code={"ZipFile":(ROOT/"aws/budget_pause.py").read_text(encoding="utf-8")})
r["BudgetPausePermission"] = resource("Lambda::Permission", FunctionName=ref("BudgetPauseFunction"),
    Action="lambda:InvokeFunction", Principal="sns.amazonaws.com", SourceArn=pause_topic)
r["BudgetPauseSubscription"] = resource("SNS::Subscription", TopicArn=pause_topic, Protocol="lambda",
    Endpoint=attr("BudgetPauseFunction","Arn"))
r["BudgetPauseSubscription"]["DependsOn"]="BudgetPausePermission"
for logical_id in list(r):
    if logical_id.startswith("BudgetPause"):
        r[logical_id]["Condition"]="EnableAlert"
r["BillingAlert"] = resource("Budgets::Budget", Budget={"BudgetName":unique_name,
    "BudgetType":"COST","TimeUnit":"MONTHLY","BudgetLimit":{"Amount":ref("MonthlyAlertUSD"),"Unit":"USD"}},
    NotificationsWithSubscribers=[{"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN",
        "Threshold":80,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"Address":ref("OwnerEmail"),"SubscriptionType":"EMAIL"}]},
    {"Fn::If":["EnablePause",{"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN",
        "Threshold":100,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"Address":pause_topic,"SubscriptionType":"SNS"},
        {"Address":ref("OwnerEmail"),"SubscriptionType":"EMAIL"}]},ref("AWS::NoValue")]}])
r["BillingAlert"]["Condition"]="EnableAlert"
r["BillingAlert"]["DependsOn"]=["BudgetPausePolicy","BudgetPauseSubscription"]
template = {
  "AWSTemplateFormatVersion":"2010-09-09",
  "Description":"Setform personal gym tracker. Private Cognito sign-in, throttled HTTP API, Lambda, and a capacity-limited DynamoDB table. The workout table is retained on stack deletion.",
  "Parameters":{
    "OwnerEmail":{"Type":"String","AllowedPattern":r"^[^\s@]+@[^\s@]+\.[^\s@]+$","Description":"Your email for the private sign-in invitation and optional billing alert."},
    "SiteOrigin":{"Type":"String","Default":site_origin,"AllowedPattern":r"^https://[A-Za-z0-9.-]+$","Description":"Exact HTTPS origin of your Setform site, without a trailing slash."},
    "SitePath":{"Type":"String","Default":site_path,"AllowedPattern":r"^/(?:[A-Za-z0-9_.-]+/)*$","Description":"Setform path, including both slashes. Use / for a root site or /repository-name/ for GitHub project Pages."},
    "EnableBillingAlert":{"Type":"String","AllowedValues":["yes","no"],"Default":"yes","Description":"Email an alert based on total AWS account spending. Choose no if you already monitor your AWS budget."},
    "EnableBudgetPause":{"Type":"String","AllowedValues":["yes","no"],"Default":"yes","Description":"Pause workout sync above the monthly budget when billing alerts are enabled. Resume manually in Lambda."},
    "MonthlyAlertUSD":{"Type":"Number","Default":5,"MinValue":1,"Description":"Account-wide monthly budget in USD. Billing data can arrive after spending exceeds this amount."}
  },
  "Conditions":{"EnableAlert":{"Fn::Equals":[ref("EnableBillingAlert"),"yes"]},
    "EnablePause":{"Fn::And":[{"Condition":"EnableAlert"},{"Fn::Equals":[ref("EnableBudgetPause"),"yes"]}]}},
  "Resources":r,
  "Outputs":{
    "ConnectTracker":{"Description":"Open this link to connect your browser to the protected API.",
      "Value":{"Fn::Sub":["${SiteOrigin}${SitePath}#api=${Endpoint}&domain=${Login}&client=${Client}",{"Endpoint":attr("Api","ApiEndpoint"),"Login":domain_url}]}},
    "WorkoutTable":{"Value":ref("Workouts")},"WorkoutFunction":{"Value":ref("Function")},"ReportFunction":{"Value":ref("ReportFunction")},
    "UserPoolId":{"Value":ref("Pool")},"ApiEndpoint":{"Value":attr("Api","ApiEndpoint")}
  }
}
(ROOT/"dist/setform-stack.json").write_text(json.dumps(template,separators=(",",":"))+"\n",encoding="utf-8")
