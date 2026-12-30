// Stage 6: Cloud Infrastructure & Managed Services (AWS-style architecture). Source: spec sections 6A-6D.
// The console is the `aws` command in the terminal plus the live map; the spec's drag-and-drop console is replaced by commands that
// return real-looking JSON, so the lab teaches the same building blocks (VPC, subnets, gateways, security-group chain, instances, RDS, ALB, S3).
import type { ChaosIncident, CourseStage, InteractiveLab, PlaygroundSpec, TopologyNode } from '../types'
import { LOCAL_FS, REMOTE_FS } from './stage1'
import { validateStage } from './validate'

const BUCKET = 'shop-uploads-123456789012'
const ssm = (target: string, cmd: string) => `aws ssm start-session --target $${target} --document-name AWS-StartInteractiveCommand --parameters command="${cmd}"`
const UD = '"docker run -d -p 8080:8080 -e DB_URL=jdbc:postgresql://$RDSEP:5432/shopdb shop-app"'
const instCmd = (v: string, name: string, subnet: string) => `${v}=$(aws ec2 run-instances --image-id ami-0f5ee92e2d63afc18 --instance-type t3.small --subnet-id $${subnet} --security-group-ids $SGAPP --user-data ${UD} --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=${name}}]' --query 'Instances[0].InstanceId' --output text)`
const subCmd = (v: string, cidr: string, az: string) => `${v}=$(aws ec2 create-subnet --vpc-id $VPC --cidr-block ${cidr} --availability-zone ${az} --query Subnet.SubnetId --output text)`
const rx = (s: string) => ({ kind: 'regex' as const, pattern: s })
const anyExit = (s: string) => ({ kind: 'regex' as const, pattern: s, expected: 'any-exit' as const })
const out = (...args: string[]) => ({ kind: 'output-contains-all' as const, args })
const fact = (path: string, expected: string | number | boolean) => ({ kind: 'state-equals' as const, pattern: `x.d.${path}`, expected })
const CAPTURE_IDS = "APPI=$(aws ec2 describe-instances --filters Name=tag:Name,Values=shop-app-1 --query 'Reservations[0].Instances[0].InstanceId' --output text)"

export const POLICY_JSON = `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenyInsecureTransport",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": ["arn:aws:s3:::${BUCKET}", "arn:aws:s3:::${BUCKET}/*"],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    }
  ]
}
`

// ---------- playground ----------

export const TOPOLOGY_NODES_6: TopologyNode[] = [
  { id: 'customer', name: 'Internet user', kind: 'laptop', x: 10, y: 16, edges: [{ to: 'nginx', protocol: 'HTTPS', port: 443, label: 'HTTPS :443' }] },
  { id: 'nginx', name: 'Application Load Balancer (public subnets)', kind: 'proxy', x: 43, y: 16, edges: [{ to: 'app', protocol: 'HTTP', port: 8080, label: 'HTTP :8080' }] },
  { id: 'app', name: 'App instances (private subnets)', kind: 'app', x: 76, y: 16, edges: [{ to: 'db', protocol: 'JDBC', port: 5432, label: 'JDBC :5432' }] },
  { id: 'db', name: 'RDS PostgreSQL (data subnets)', kind: 'database', x: 76, y: 74, edges: [] },
  { id: 'laptop', name: 'Your laptop (aws CLI)', kind: 'laptop', x: 10, y: 74, edges: [{ to: 'vps', protocol: 'HTTPS', port: 443, label: 'aws API' }] },
  { id: 'vps', name: 'Cloud account (VPC 10.20.0.0/16)', kind: 'ci', x: 43, y: 74, edges: [{ to: 'app', protocol: 'TCP', label: 'launches' }] },
]

export const PLAYGROUND_STAGE6: PlaygroundSpec = {
  layout: 'split-vertical',
  terminal: { shell: 'bash', supportedCommands: ['everything from Stages 1 to 5', 'aws ec2', 'aws elbv2', 'aws rds', 'aws s3', 'aws s3api', 'aws ssm start-session', 'shell variables: VPC=$(...)'], filesystem: LOCAL_FS, remoteFilesystem: REMOTE_FS, editor: 'nano' },
  topology: { nodes: TOPOLOGY_NODES_6, showHealthBadges: true },
  rescueConsole: false,
}

// ---------- labs ----------

export const LABS_6: InteractiveLab[] = [
  {
    id: 'lab-6-1', title: 'Lab 6.1 — Build the gated smart city: VPC, subnets, gates, bouncers, instances, database and load balancer', environment: 'terminal', estimatedMinutes: 40,
    objective: 'Build the whole network from the command line, in the order a real project builds it: the walled city, public showrooms and private factories, the gates, the chained bouncers, the bonded warehouse (RDS), two app instances with no public door, and the load balancer. Shell variables carry each new id to the next command.',
    steps: [
      { instruction: 'You work from your laptop with the aws command. Ask the cloud who you are.', command: 'aws sts get-caller-identity', expectedOutput: '"Account": "123456789012"', validation: out('123456789012'), hintAfterAttempts: 2, hintText: 'aws sts get-caller-identity' },
      { instruction: 'Build the walled city: a VPC with the range 10.20.0.0/16. The new id is kept in a variable called VPC.', command: "VPC=$(aws ec2 create-vpc --cidr-block 10.20.0.0/16 --tag-specifications 'ResourceType=vpc,Tags=[{Key=Name,Value=shop-vpc}]' --query Vpc.VpcId --output text)", validation: fact('cloudVpc', true), hintAfterAttempts: 2, hintText: 'VPC=$(...) runs the command inside and stores what it prints. --query picks the id out of the JSON, --output text prints it plain.' },
      { instruction: 'Let machines in the city have names (DNS hostnames).', command: 'aws ec2 modify-vpc-attribute --vpc-id $VPC --enable-dns-hostnames', validation: fact('vpcDns', true), hintAfterAttempts: 2, hintText: 'aws ec2 modify-vpc-attribute --vpc-id $VPC --enable-dns-hostnames' },
      { instruction: 'First showroom (public subnet) in zone a. Keep its id in PUB1.', command: subCmd('PUB1', '10.20.1.0/24', 'ap-south-1a'), validation: fact('subnetCount', 1), hintAfterAttempts: 2, hintText: 'A subnet is a slice of the VPC range in one zone: 10.20.1.0/24 in ap-south-1a.' },
      { instruction: 'Second showroom in zone b (PUB2). Two zones means one fire cannot close both.', command: subCmd('PUB2', '10.20.2.0/24', 'ap-south-1b'), validation: fact('subnetCount', 2), hintAfterAttempts: 2, hintText: 'Same command with 10.20.2.0/24 and ap-south-1b.' },
      { instruction: 'Showrooms hand every new machine a street address (public IP). Switch it on for BOTH public subnets.', command: 'aws ec2 modify-subnet-attribute --subnet-id $PUB1 --map-public-ip-on-launch && aws ec2 modify-subnet-attribute --subnet-id $PUB2 --map-public-ip-on-launch', validation: fact('pubMapIp', 2), hintAfterAttempts: 2, hintText: 'Run modify-subnet-attribute --map-public-ip-on-launch once for each public subnet.' },
      { instruction: 'Build the city gate: an internet gateway. Keep its id in IGW.', command: 'IGW=$(aws ec2 create-internet-gateway --query InternetGateway.InternetGatewayId --output text)', validation: rx('^IGW=\\$\\(aws ec2 create-internet-gateway\\b'), hintAfterAttempts: 2, hintText: 'IGW=$(aws ec2 create-internet-gateway --query InternetGateway.InternetGatewayId --output text)' },
      { instruction: 'Attach the gate to the city wall.', command: 'aws ec2 attach-internet-gateway --internet-gateway-id $IGW --vpc-id $VPC', validation: fact('igwAttached', true), hintAfterAttempts: 2, hintText: 'aws ec2 attach-internet-gateway --internet-gateway-id $IGW --vpc-id $VPC' },
      { instruction: 'A road map for the showrooms: a public route table. Keep its id in RTPUB.', command: 'RTPUB=$(aws ec2 create-route-table --vpc-id $VPC --query RouteTable.RouteTableId --output text)', validation: fact('rtbCount', 1), hintAfterAttempts: 2, hintText: 'RTPUB=$(aws ec2 create-route-table --vpc-id $VPC --query RouteTable.RouteTableId --output text)' },
      { instruction: 'On that map, send everything that is not inside the city (0.0.0.0/0) to the gate.', command: 'aws ec2 create-route --route-table-id $RTPUB --destination-cidr-block 0.0.0.0/0 --gateway-id $IGW', validation: out('"Return": true'), hintAfterAttempts: 2, hintText: 'aws ec2 create-route --route-table-id $RTPUB --destination-cidr-block 0.0.0.0/0 --gateway-id $IGW' },
      { instruction: 'Hand that map to both showrooms (associate it with PUB1 and PUB2). A subnet whose map leads to the gate is public.', command: 'aws ec2 associate-route-table --route-table-id $RTPUB --subnet-id $PUB1 && aws ec2 associate-route-table --route-table-id $RTPUB --subnet-id $PUB2', validation: fact('pubSubnets', 2), hintAfterAttempts: 2, hintText: 'associate-route-table once for PUB1 and once for PUB2.' },
      { instruction: 'Now the factories with no outside door: two private subnets for the app, APP1 (zone a) and APP2 (zone b).', command: `${subCmd('APP1', '10.20.11.0/24', 'ap-south-1a')} && ${subCmd('APP2', '10.20.12.0/24', 'ap-south-1b')}`.replace(' && ', '\n'), validation: fact('subnetCount', 4), hintAfterAttempts: 2, hintText: 'Two create-subnet commands: 10.20.11.0/24 in zone a (APP1) and 10.20.12.0/24 in zone b (APP2). Type them one after the other.' },
      { instruction: 'And two data subnets for the warehouse, DB1 and DB2.', command: `${subCmd('DB1', '10.20.21.0/24', 'ap-south-1a')}\n${subCmd('DB2', '10.20.22.0/24', 'ap-south-1b')}`, validation: fact('subnetCount', 6), hintAfterAttempts: 2, hintText: '10.20.21.0/24 in zone a (DB1) and 10.20.22.0/24 in zone b (DB2).' },
      { instruction: 'Private factories still need to post letters out (OS updates, image pulls). Rent a fixed street address and put a NAT gateway in a PUBLIC subnet. First the address (EIP).', command: 'EIP=$(aws ec2 allocate-address --query AllocationId --output text)', validation: rx('^EIP=\\$\\(aws ec2 allocate-address\\b'), hintAfterAttempts: 2, hintText: 'EIP=$(aws ec2 allocate-address --query AllocationId --output text)' },
      { instruction: 'The NAT gateway, in the public subnet PUB1.', command: 'NAT=$(aws ec2 create-nat-gateway --subnet-id $PUB1 --allocation-id $EIP --query NatGateway.NatGatewayId --output text)', validation: fact('natCount', 1), hintAfterAttempts: 2, hintText: 'NAT=$(aws ec2 create-nat-gateway --subnet-id $PUB1 --allocation-id $EIP --query NatGateway.NatGatewayId --output text)' },
      { instruction: 'A NAT gateway takes about a minute. Wait until it is available.', command: 'aws ec2 wait nat-gateway-available --nat-gateway-ids $NAT', validation: anyExit('^aws\\s+ec2\\s+wait\\s+nat-gateway-available\\b'), hintAfterAttempts: 2, hintText: 'aws ec2 wait nat-gateway-available --nat-gateway-ids $NAT' },
      { instruction: 'A second road map, for the factories: a private route table (RTPRIV).', command: 'RTPRIV=$(aws ec2 create-route-table --vpc-id $VPC --query RouteTable.RouteTableId --output text)', validation: fact('rtbCount', 2), hintAfterAttempts: 2, hintText: 'RTPRIV=$(aws ec2 create-route-table --vpc-id $VPC --query RouteTable.RouteTableId --output text)' },
      { instruction: 'Its way out is the NAT (outbound only: nobody outside can start a conversation with a factory).', command: 'aws ec2 create-route --route-table-id $RTPRIV --destination-cidr-block 0.0.0.0/0 --nat-gateway-id $NAT', validation: out('"Return": true'), hintAfterAttempts: 2, hintText: 'aws ec2 create-route --route-table-id $RTPRIV --destination-cidr-block 0.0.0.0/0 --nat-gateway-id $NAT' },
      { instruction: 'Hand that map to the two app subnets.', command: 'aws ec2 associate-route-table --route-table-id $RTPRIV --subnet-id $APP1 && aws ec2 associate-route-table --route-table-id $RTPRIV --subnet-id $APP2', validation: fact('privNat', 2), hintAfterAttempts: 2, hintText: 'associate-route-table with $RTPRIV for APP1 and for APP2.' },
      { instruction: 'Now the bouncers. Three guest lists: sg-alb (the gate bouncer), sg-app (the showroom bouncer), sg-rds (the warehouse bouncer).', command: "SGALB=$(aws ec2 create-security-group --group-name sg-alb --description alb --vpc-id $VPC --query GroupId --output text)\nSGAPP=$(aws ec2 create-security-group --group-name sg-app --description app --vpc-id $VPC --query GroupId --output text)\nSGRDS=$(aws ec2 create-security-group --group-name sg-rds --description rds --vpc-id $VPC --query GroupId --output text)", validation: fact('sgCount', 3), hintAfterAttempts: 2, hintText: 'Three create-security-group commands, one per name, each stored in its own variable.' },
      { instruction: 'The gate bouncer lets anyone in on 443 (HTTPS).', command: 'aws ec2 authorize-security-group-ingress --group-id $SGALB --protocol tcp --port 443 --cidr 0.0.0.0/0', validation: fact('sgAlbOpen', true), hintAfterAttempts: 2, hintText: 'aws ec2 authorize-security-group-ingress --group-id $SGALB --protocol tcp --port 443 --cidr 0.0.0.0/0' },
      { instruction: 'The showroom bouncer accepts port 8080 ONLY from the gate bouncer: the source is a group, not an address range.', command: 'aws ec2 authorize-security-group-ingress --group-id $SGAPP --protocol tcp --port 8080 --source-group $SGALB', validation: fact('sgAppFromAlb', true), hintAfterAttempts: 2, hintText: 'Use --source-group $SGALB instead of --cidr.' },
      { instruction: 'The warehouse bouncer accepts 5432 ONLY from the showroom bouncer. There is no entry for 0.0.0.0/0, ever.', command: 'aws ec2 authorize-security-group-ingress --group-id $SGRDS --protocol tcp --port 5432 --source-group $SGAPP', validation: fact('sgChainOk', true), hintAfterAttempts: 2, hintText: 'aws ec2 authorize-security-group-ingress --group-id $SGRDS --protocol tcp --port 5432 --source-group $SGAPP' },
      { instruction: 'The bonded warehouse needs a list of the data subnets it may live in (a subnet group covering two zones).', command: 'aws rds create-db-subnet-group --db-subnet-group-name shop-db-subnets --db-subnet-group-description shop --subnet-ids $DB1 $DB2', validation: out('shop-db-subnets'), hintAfterAttempts: 2, hintText: 'aws rds create-db-subnet-group --db-subnet-group-name shop-db-subnets --db-subnet-group-description shop --subnet-ids $DB1 $DB2' },
      { instruction: 'Rent the warehouse: PostgreSQL, Multi-AZ (a standby in the other zone) and encrypted storage, guarded by sg-rds.', command: 'aws rds create-db-instance --db-instance-identifier shop-db --db-instance-class db.t3.medium --engine postgres --master-username shopuser --master-user-password ShopPass123! --allocated-storage 20 --multi-az --storage-encrypted --vpc-security-group-ids $SGRDS --db-subnet-group-name shop-db-subnets', validation: fact('rdsHardened', true), hintAfterAttempts: 2, hintText: 'Do not forget --multi-az and --storage-encrypted.' },
      { instruction: 'Building a warehouse takes a few minutes. Wait until it is available.', command: 'aws rds wait db-instance-available --db-instance-identifier shop-db', validation: anyExit('^aws\\s+rds\\s+wait\\s+db-instance-available\\b'), hintAfterAttempts: 2, hintText: 'aws rds wait db-instance-available --db-instance-identifier shop-db' },
      { instruction: 'Ask for the warehouse address and keep it in RDSEP.', command: "RDSEP=$(aws rds describe-db-instances --db-instance-identifier shop-db --query 'DBInstances[0].Endpoint.Address' --output text)", validation: rx('^RDSEP=\\$\\(aws rds describe-db-instances\\b'), hintAfterAttempts: 2, hintText: "RDSEP=$(aws rds describe-db-instances --db-instance-identifier shop-db --query 'DBInstances[0].Endpoint.Address' --output text)" },
      { instruction: 'Read the address back. It should look like shop-db.xxxx.ap-south-1.rds.amazonaws.com.', command: 'echo $RDSEP', expectedOutput: 'shop-db.xxxx.ap-south-1.rds.amazonaws.com', validation: out('rds.amazonaws.com'), hintAfterAttempts: 2, hintText: 'echo $RDSEP' },
      { instruction: 'Launch the first app instance in the private subnet APP1 behind sg-app. Its start-up script tells the shop where the database is. Note: no public IP is requested.', command: instCmd('APPI', 'shop-app-1', 'APP1'), validation: fact('instanceCount', 1), hintAfterAttempts: 2, hintText: 'Copy the whole run-instances command: it sets the subnet, the security group, the user-data and the Name tag.' },
      { instruction: 'The second instance, in zone b (APP2).', command: instCmd('APPI2', 'shop-app-2', 'APP2'), validation: fact('instanceCount', 2), hintAfterAttempts: 2, hintText: 'Same command with APPI2, shop-app-2 and $APP2.' },
      { instruction: 'Wait until both are running.', command: 'aws ec2 wait instance-running --instance-ids $APPI $APPI2', validation: anyExit('^aws\\s+ec2\\s+wait\\s+instance-running\\b'), hintAfterAttempts: 2, hintText: 'aws ec2 wait instance-running --instance-ids $APPI $APPI2' },
      { instruction: 'Prove the factories have no street door: the public IP must be None.', command: "aws ec2 describe-instances --instance-ids $APPI --query 'Reservations[0].Instances[0].PublicIpAddress' --output text", expectedOutput: 'None', validation: out('None'), hintAfterAttempts: 2, hintText: "aws ec2 describe-instances --instance-ids $APPI --query 'Reservations[0].Instances[0].PublicIpAddress' --output text" },
      { instruction: 'Knock on the warehouse door from inside the app instance (a session runs one command there).', command: ssm('APPI', 'nc -zv $RDSEP 5432'), expectedOutput: 'Connection to ... 5432 port [tcp/postgresql] succeeded!', validation: out('succeeded'), hintAfterAttempts: 2, hintText: 'The session runs nc -zv inside the instance. If it times out, check the guest list of sg-rds.' },
      { instruction: 'The gate: an Application Load Balancer across the two public subnets, behind sg-alb.', command: "ALB=$(aws elbv2 create-load-balancer --name shop-alb --subnets $PUB1 $PUB2 --security-groups $SGALB --query 'LoadBalancers[0].LoadBalancerArn' --output text)", validation: fact('albExists', true), hintAfterAttempts: 2, hintText: 'Two public subnets in two zones are required.' },
      { instruction: 'A target group: where the gate sends visitors, and which page it asks to see if a showroom is alive (/api/health).', command: "TG=$(aws elbv2 create-target-group --name shop-tg --protocol HTTP --port 8080 --vpc-id $VPC --health-check-path /api/health --query 'TargetGroups[0].TargetGroupArn' --output text)", validation: fact('tgExists', true), hintAfterAttempts: 2, hintText: 'The health check path must be a page the app really answers.' },
      { instruction: 'Register both instances as targets.', command: 'aws elbv2 register-targets --target-group-arn $TG --targets Id=$APPI Id=$APPI2', validation: fact('targetsTotal', 2), hintAfterAttempts: 2, hintText: 'aws elbv2 register-targets --target-group-arn $TG --targets Id=$APPI Id=$APPI2' },
      { instruction: 'Open the gate: a listener on port 80 that forwards to the target group.', command: 'aws elbv2 create-listener --load-balancer-arn $ALB --protocol HTTP --port 80 --default-actions Type=forward,TargetGroupArn=$TG', validation: fact('listenerExists', true), hintAfterAttempts: 2, hintText: 'aws elbv2 create-listener --load-balancer-arn $ALB --protocol HTTP --port 80 --default-actions Type=forward,TargetGroupArn=$TG' },
      { instruction: 'The gate checks each showroom a few times before it trusts it. Let the checks run (about 3 minutes).', command: 'sleep 200', validation: rx('^sleep\\s+\\d{3,}\\s*$'), hintAfterAttempts: 2, hintText: 'sleep 200 passes the time (instantly, here).' },
      { instruction: 'Ask the gate what it thinks of the showrooms.', command: "aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.State' --output text", expectedOutput: 'healthy healthy', validation: out('healthy'), hintAfterAttempts: 2, hintText: "aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.State' --output text" },
    ],
  },
  {
    id: 'lab-6-2', title: 'Lab 6.2 — The delivery scooters: HikariCP tuning against the managed database', environment: 'terminal', estimatedMinutes: 15,
    objective: 'Look at the shop\'s connection pool, turn on Actuator so the pool can be observed, size the pool against what the database allows (2 instances x pool size must stay well under the database limit of 100), and prove it under a load burst.',
    steps: [
      { instruction: 'Pick up the id of the first app instance (skip if the variable is still set from Lab 6.1).', command: CAPTURE_IDS, validation: rx('^APPI=\\$\\(aws ec2 describe-instances\\b'), hintAfterAttempts: 2, hintText: CAPTURE_IDS },
      { instruction: 'And the second one.', command: "APPI2=$(aws ec2 describe-instances --filters Name=tag:Name,Values=shop-app-2 --query 'Reservations[0].Instances[0].InstanceId' --output text)", validation: rx('^APPI2=\\$\\(aws ec2 describe-instances\\b'), hintAfterAttempts: 2, hintText: 'Same command with shop-app-2 and APPI2.' },
      { instruction: 'Read the shop\'s settings inside the instance. The scooter fleet is maximum-pool-size.', command: ssm('APPI', 'cat /opt/shop/application.properties'), expectedOutput: '... maximum-pool-size=10 ...', validation: out('maximum-pool-size=10'), hintAfterAttempts: 2, hintText: 'The session runs cat inside the instance.' },
      { instruction: 'To watch the scooters you need Spring Actuator. The patched build v1.2 includes it. Update the first instance.', command: ssm('APPI', 'sudo shop-update v1.2'), expectedOutput: 'Pulling shop:v1.2 ... done', validation: out('Restarting shop'), hintAfterAttempts: 2, hintText: 'sudo shop-update v1.2 runs inside the instance.' },
      { instruction: 'Update the second instance too.', command: ssm('APPI2', 'sudo shop-update v1.2'), validation: fact('actuatorOn', true), hintAfterAttempts: 2, hintText: 'Same command with $APPI2.' },
      { instruction: 'How many scooters does the shop own?', command: ssm('APPI', 'curl -s localhost:8080/actuator/metrics/hikaricp.connections.max'), expectedOutput: '"value": 10', validation: out('"value":10'), hintAfterAttempts: 2, hintText: 'curl -s localhost:8080/actuator/metrics/hikaricp.connections.max, run inside the instance.' },
      { instruction: 'Send a burst of 100 requests at the shop.', command: ssm('APPI', 'loadtest'), expectedOutput: 'status 200: 100', validation: out('status 200: 100'), hintAfterAttempts: 2, hintText: 'loadtest is a small tool on the instance.' },
      { instruction: 'Size the fleet. The database allows about 100 connections; two instances with 15 scooters each use 30, which leaves plenty for admin and monitoring. Change the setting and restart the shop on the first instance.', command: ssm('APPI', "sed -i 's/maximum-pool-size=10/maximum-pool-size=15/' /opt/shop/application.properties && sudo systemctl restart shop"), validation: fact('poolSize', 15), hintAfterAttempts: 2, hintText: "sed -i 's/maximum-pool-size=10/maximum-pool-size=15/' /opt/shop/application.properties && sudo systemctl restart shop" },
      { instruction: 'Do the same on the second instance, so the fleet is symmetrical.', command: ssm('APPI2', "sed -i 's/maximum-pool-size=10/maximum-pool-size=15/' /opt/shop/application.properties && sudo systemctl restart shop"), validation: rx('maximum-pool-size=15'), hintAfterAttempts: 2, hintText: 'Same command with $APPI2.' },
      { instruction: 'Check the new fleet size on the first instance.', command: ssm('APPI', 'curl -s localhost:8080/actuator/metrics/hikaricp.connections.max'), expectedOutput: '"value": 15', validation: out('"value":15'), hintAfterAttempts: 2, hintText: 'The same metrics command as before.' },
    ],
  },
  {
    id: 'lab-6-3', title: 'Lab 6.3 — The document vault: a private bucket and a signed visitor pass', environment: 'terminal', estimatedMinutes: 12,
    objective: 'Create a private S3 bucket, lock it so only encrypted (TLS) connections work, store a file, and create a presigned URL: a pass that lets a browser upload or download one object for a limited time.',
    steps: [
      { instruction: 'Create the vault (a bucket).', command: `aws s3 mb s3://${BUCKET}`, expectedOutput: `make_bucket: ${BUCKET}`, validation: fact('bucketCount', 1), hintAfterAttempts: 2, hintText: `aws s3 mb s3://${BUCKET}` },
      { instruction: 'Write the vault rules: deny everything unless the connection is encrypted (aws:SecureTransport). Save with Ctrl+O, then Ctrl+X.', command: 'nano policy.json', snippet: { title: 'policy.json', text: POLICY_JSON }, validation: { kind: 'file-exists', args: ['/home/learner/shop-app/policy.json', 'local'] }, hintAfterAttempts: 2, hintText: 'Paste the whole JSON snippet and save.' },
      { instruction: 'Hand the rules to the vault.', command: `aws s3api put-bucket-policy --bucket ${BUCKET} --policy file://policy.json`, validation: fact('bucketTlsOnly', true), hintAfterAttempts: 2, hintText: 'file://policy.json tells the command to read the JSON from your file.' },
      { instruction: 'Read the rules back.', command: `aws s3api get-bucket-policy --bucket ${BUCKET}`, expectedOutput: '... SecureTransport ...', validation: out('SecureTransport'), hintAfterAttempts: 2, hintText: `aws s3api get-bucket-policy --bucket ${BUCKET}` },
      { instruction: 'Make a small file to store.', command: 'echo "invoice" > invoice.pdf', validation: rx('^echo\\s+.*>\\s*invoice\\.pdf\\s*$'), hintAfterAttempts: 2, hintText: 'echo "invoice" > invoice.pdf' },
      { instruction: 'Store it in the vault.', command: `aws s3 cp invoice.pdf s3://${BUCKET}/invoices/invoice.pdf`, expectedOutput: `upload: invoice.pdf to s3://${BUCKET}/invoices/invoice.pdf`, validation: fact('bucketObjects', 1), hintAfterAttempts: 2, hintText: `aws s3 cp invoice.pdf s3://${BUCKET}/invoices/invoice.pdf` },
      { instruction: 'Create a visitor pass for that object that expires in 15 minutes (900 seconds).', command: `aws s3 presign s3://${BUCKET}/invoices/invoice.pdf --expires-in 900`, expectedOutput: 'https://...?X-Amz-Expires=900&X-Amz-Signature=...', validation: out('X-Amz-Expires=900'), hintAfterAttempts: 2, hintText: '--expires-in is in seconds.' },
      { instruction: 'Check how the object is stored: it must be encrypted at rest.', command: `aws s3api head-object --bucket ${BUCKET} --key invoices/invoice.pdf`, expectedOutput: '"ServerSideEncryption": "aws:kms"', validation: out('aws:kms'), hintAfterAttempts: 2, hintText: 'head-object shows the object\'s properties without downloading it.' },
    ],
  },
]

// ---------- chaos labs ----------

export const CHAOS_6: ChaosIncident[] = [
  {
    id: 'chaos-6-1', title: 'The Warehouse Bouncer Lost the Guest List', injectionScript: 'sgBlocked()',
    symptom: 'Both app instances fail to start their database pool. The shop log says the connection attempt failed with "connect timed out". Your terminal now has the variables $APPI, $SGAPP, $SGRDS and $RDSEP ready.',
    imagineAnalogy: 'The bonded warehouse\'s bouncer has a guest list, but someone printed last week\'s version: the showroom\'s new scooters are not on it, so they are simply ignored at the door. Refused means the door was slammed; a timeout means the door never answered.',
    diagnosticTrail: [
      { instruction: 'Read the shop\'s log inside the first app instance.', command: ssm('APPI', 'journalctl -u shop -n 20'), validation: out('Exception during pool initialization'), hintAfterAttempts: 2, hintText: 'The session runs journalctl -u shop -n 20 inside the instance.' },
      { instruction: 'Knock on the warehouse door from inside the instance. Timeout or refused?', command: ssm('APPI', 'nc -zv $RDSEP 5432'), validation: out('timed out'), hintAfterAttempts: 2, hintText: 'A silent firewall drop is a timeout.' },
      { instruction: 'Is the warehouse address even found (DNS)?', command: ssm('APPI', 'dig +short $RDSEP'), validation: out('10.20.'), hintAfterAttempts: 2, hintText: 'dig +short prints the address. An answer means DNS is fine.' },
      { instruction: 'Read the warehouse bouncer\'s guest list.', command: "aws ec2 describe-security-groups --group-ids $SGRDS --query 'SecurityGroups[0].IpPermissions'", validation: out('[]'), hintAfterAttempts: 2, hintText: "aws ec2 describe-security-groups --group-ids $SGRDS --query 'SecurityGroups[0].IpPermissions'. An empty list means nobody is allowed." },
    ],
    exactFix: [
      { instruction: 'Put the showroom bouncer\'s group on the warehouse guest list for port 5432.', command: 'aws ec2 authorize-security-group-ingress --group-id $SGRDS --protocol tcp --port 5432 --source-group $SGAPP', validation: fact('sgChainOk', true), hintAfterAttempts: 2, hintText: 'The source is a group (--source-group $SGAPP), not an address range.' },
      { instruction: 'Knock again.', command: ssm('APPI', 'nc -zv $RDSEP 5432'), validation: out('succeeded'), hintAfterAttempts: 2, hintText: 'The same nc command as before.' },
      { instruction: 'Confirm the shop\'s pool starts.', command: ssm('APPI', 'journalctl -u shop -n 20'), validation: out('HikariPool-1 - Start completed'), hintAfterAttempts: 2, hintText: 'The same journalctl command.' },
    ],
    lesson: 'A timeout is the signature of a silent firewall drop; "connection refused" means the host answered and nothing listens. Chain security groups by group (app group to database group), never by 0.0.0.0/0.',
    relatedScenarios: [],
  },
  {
    id: 'chaos-6-2', title: 'All Scooters Checked Out, None Returned', injectionScript: 'poolExhausted()',
    symptom: 'Under load the API fails with "Connection is not available, request timed out after 30000ms". The CPU of the app and of the database look normal. Your terminal has $APPI, $APPI2 and the other ids ready.',
    imagineAnalogy: 'The showroom has 10 delivery scooters. Staff keep checking them out for "quick errands" and parking them in personal garages (connections acquired but never closed). New orders wait at the counter; after 30 seconds they leave angry.',
    diagnosticTrail: [
      { instruction: 'How many scooters are out right now?', command: ssm('APPI', 'curl -s localhost:8080/actuator/metrics/hikaricp.connections.active'), validation: out('"value":10'), hintAfterAttempts: 2, hintText: 'hikaricp.connections.active at the pool maximum (10) means every scooter is out.' },
      { instruction: 'How many orders are waiting at the counter?', command: ssm('APPI', 'curl -s localhost:8080/actuator/metrics/hikaricp.connections.pending'), validation: out('"value":24'), hintAfterAttempts: 2, hintText: 'curl -s localhost:8080/actuator/metrics/hikaricp.connections.pending' },
      { instruction: 'The leak detector writes who parked the scooters. Read the log.', command: ssm('APPI', 'journalctl -u shop -n 20'), validation: out('findOpenOrders'), hintAfterAttempts: 2, hintText: 'Look for "Connection leak detection triggered" and the stack trace line.' },
    ],
    exactFix: [
      { instruction: 'The patched build v1.1 closes the connection in OrderRepository.findOpenOrders (try-with-resources). Roll it out to the first instance.', command: ssm('APPI', 'sudo shop-update v1.1'), validation: out('Restarting shop'), hintAfterAttempts: 2, hintText: 'sudo shop-update v1.1 inside the instance.' },
      { instruction: 'And to the second.', command: ssm('APPI2', 'sudo shop-update v1.1'), validation: fact('leakFixed', true), hintAfterAttempts: 2, hintText: 'Same command with $APPI2.' },
      { instruction: 'Run the load burst again.', command: ssm('APPI', 'loadtest'), validation: out('status 200: 100'), hintAfterAttempts: 2, hintText: 'loadtest should now pass for all 100 requests.' },
      { instruction: 'The scooters should be back in the garage between bursts.', command: ssm('APPI', 'curl -s localhost:8080/actuator/metrics/hikaricp.connections.active'), validation: out('"value":1'), hintAfterAttempts: 2, hintText: 'Active falls back to about the idle level.' },
    ],
    lesson: 'When requests fail but the CPU is calm, look at the pool: active pinned at the maximum with pending growing is a connection leak. Always return connections (try-with-resources) and set leak-detection-threshold so the stack trace names the culprit.',
    relatedScenarios: [],
  },
  {
    id: 'chaos-6-3', title: 'One Showroom Burned Down; Visitors Get Turned Away at the Door', injectionScript: 'azFailure()',
    symptom: 'About half of the requests to the load balancer return 502. One of the two app instances is dead after a zone failure. Your terminal has $APPI, $APPI2, $TG and $ALBDNS ready.',
    imagineAnalogy: 'The smart city has two showrooms and one caught fire. But the gatekeeper keeps sending every other visitor to the burned showroom, because nobody told him it is gone and the page he asks each showroom to show does not exist.',
    diagnosticTrail: [
      { instruction: 'What does the gate think of each showroom?', command: "aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.State' --output text", validation: out('unhealthy'), hintAfterAttempts: 2, hintText: "aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.State' --output text" },
      { instruction: 'And why? Read the reasons.', command: "aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.Reason' --output text", validation: out('ResponseCodeMismatch'), hintAfterAttempts: 2, hintText: 'Change State to Reason in the query.' },
      { instruction: 'Look at what visitors get through the gate (the code only). Run it until you see a 502.', command: ssm('APPI', 'curl -s -o /dev/null -w "%{http_code}" http://$ALBDNS/'), validation: out('502'), hintAfterAttempts: 2, hintText: 'The gate alternates between the two showrooms; the dead one answers 502.' },
      { instruction: 'Does the surviving showroom answer the page the gate asks for (/actuator/health)?', command: ssm('APPI', 'curl -s localhost:8080/actuator/health'), validation: out('404'), hintAfterAttempts: 2, hintText: 'The app has no Actuator yet, so that page does not exist.' },
    ],
    exactFix: [
      { instruction: 'Install the build that has Spring Actuator (v1.2) on the survivor.', command: ssm('APPI', 'sudo shop-update v1.2'), validation: out('Restarting shop'), hintAfterAttempts: 2, hintText: 'sudo shop-update v1.2 inside the instance.' },
      { instruction: 'Tell the gate to ask for /actuator/health, to trust a showroom after 2 good answers, and to ask every 15 seconds.', command: 'aws elbv2 modify-target-group --target-group-arn $TG --health-check-path /actuator/health --healthy-threshold-count 2 --health-check-interval-seconds 15', validation: fact('albHealthTuned', true), hintAfterAttempts: 2, hintText: '--health-check-path /actuator/health --healthy-threshold-count 2 --health-check-interval-seconds 15' },
      { instruction: 'Tell the gate the burned showroom is gone.', command: 'aws elbv2 deregister-targets --target-group-arn $TG --targets Id=$APPI2', validation: fact('targetsTotal', 1), hintAfterAttempts: 2, hintText: 'aws elbv2 deregister-targets --target-group-arn $TG --targets Id=$APPI2' },
      { instruction: 'The target group should now be one healthy target.', command: "aws elbv2 describe-target-health --target-group-arn $TG --query 'TargetHealthDescriptions[].TargetHealth.State' --output text", validation: out('healthy'), hintAfterAttempts: 2, hintText: 'The same describe-target-health command.' },
      { instruction: 'Visitors should all get through now.', command: ssm('APPI', 'curl -s -o /dev/null -w "%{http_code}" http://$ALBDNS/'), validation: out('200'), hintAfterAttempts: 2, hintText: 'Run it a few times: always 200.' },
    ],
    lesson: 'A load balancer is only as good as its health check: point it at a page the app really serves (Actuator), tune the thresholds, and remove dead targets. Then losing one zone costs nothing.',
    relatedScenarios: [],
  },
]

// ---------- the stage ----------

export const STAGE_6: CourseStage = {
  id: 'stage-6-cloud', number: 6, title: 'Cloud Infrastructure & Managed Services', eraName: 'The Gated Smart City',
  imagineCard: {
    headline: 'Moving Into the Gated Smart City',
    analogy: [
      'Imagine your factory moves out of its standalone shed into a gated smart-city industrial park.',
      'The VPC is the walled city: your own private road network inside a giant metropolis. Nobody outside the walls sees your trucks. Public subnets are the showrooms on Main Street, the only buildings with doors facing the outside world. Private subnets are the factories deep inside the city, with no outside door at all: every delivery comes through the city\'s own gate system.',
      'Security groups are bouncers with guest lists chained together. The gate bouncer (the load balancer) allows 80/443 from anywhere and passes visitors only to the showroom bouncer, who accepts only the gate bouncer. The warehouse bouncer accepts only the showroom bouncer on port 5432. There is no direct path from the street to the warehouse, ever.',
      'Managed RDS is the city-run bonded warehouse: professional guards handle inventory safety (backups, patching, failover). You rent shelf space and never fix the roof. S3 is the city\'s infinite document vault, with signed, expiring visitor passes (presigned URLs).',
      'The HikariCP connection pool is the fleet of delivery scooters between the showroom and the warehouse. If all scooters are checked out and never returned (a connection leak), new orders wait 30 seconds and die.',
    ].join('\n\n'),
    mappingTable: {
      id: 'stage6-imagine-map', title: 'The smart city, translated', columns: ['Concept', 'In the Analogy'],
      rows: [
        ['VPC', 'The walled city'],
        ['Public subnet', 'Showrooms on Main Street (a door to the outside)'],
        ['Private subnet', 'Factories inside the city (no outside door)'],
        ['Internet gateway / NAT gateway', 'The city gate / a one-way post box for letters going out'],
        ['Security group', 'A bouncer with a guest list; lists are chained by group'],
        ['Application Load Balancer', 'The gatekeeper who sends visitors to a healthy showroom'],
        ['RDS (Multi-AZ)', 'The city-run bonded warehouse with a standby in another district'],
        ['S3 + presigned URL', 'The document vault and a timed visitor pass'],
        ['HikariCP pool', 'The delivery scooters between showroom and warehouse'],
      ],
    },
    illustrationPrompt: 'Warm flat illustration of a walled smart city seen from above. A big gate on the left, a row of colourful showrooms along Main Street, and deeper inside a few factories with no street doors. A bonded warehouse with two guards and a twin building behind it, a vault labelled S3, and a fleet of ten scooters parked between a showroom and the warehouse. Pastel, friendly, minimal text.',
  },
  architectureFlow: [
    {
      id: 'stage-6-layout', kind: 'ascii', title: 'Stage 6 layout: the VPC', caption: 'Chained bouncers: the street can reach only the load balancer; only the load balancer can reach the app; only the app can reach the database.',
      asciiArt: `Internet ──443──▶ [ Internet gateway ]
                       │
┌──────────────────────┴────────── VPC 10.20.0.0/16 ──────────────────────────────┐
│  public subnets  10.20.1.0/24 (a)   10.20.2.0/24 (b)                            │
│      ┌────────────────────────────────────────┐   sg-alb: 443 from anywhere     │
│      │   Application Load Balancer            │                                 │
│      └───────────────┬────────────────────────┘                                 │
│  private subnets     │ :8080  (sg-app: only from sg-alb)                        │
│      10.20.11.0/24 (a)  app 1        10.20.12.0/24 (b)  app 2    ── NAT ──▶ out │
│                      │ :5432  (sg-rds: only from sg-app)                        │
│  data subnets   10.20.21.0/24 (a)  RDS primary    10.20.22.0/24 (b) standby     │
└─────────────────────────────────────────────────────────────────────────────────┘`,
    },
    {
      id: 'stage-6-mermaid', kind: 'mermaid-flowchart', title: 'Stage 6 as a flowchart',
      mermaidCode: `flowchart LR
    U[Internet user] -- "HTTPS :443" --> IGW[Internet gateway<br/>city gate]
    IGW --> ALB[Application Load Balancer<br/>public subnets in two zones<br/>sg-alb: 443 from anywhere]
    ALB -- "HTTP :8080" --> APP1[App instance 1<br/>private subnet a]
    ALB -- "HTTP :8080" --> APP2[App instance 2<br/>private subnet b]
    APP1 -- "JDBC 5432<br/>HikariCP pool" --> RDS[(RDS PostgreSQL<br/>data subnets, Multi-AZ)]
    APP2 -- "JDBC 5432" --> RDS
    APP1 -- "TLS 443" --> S3[S3 bucket<br/>private files + policy]
    SG[Chained security groups] -. "alb to app to rds" .- ALB`,
      asciiArt: `user ──▶ gate (IGW) ──▶ load balancer ──▶ app 1 / app 2 (private) ──▶ RDS (Multi-AZ, private)
                                               └──▶ S3 (TLS only)`,
    },
    {
      id: 'stage-6-before-after', kind: 'before-after-diff', title: 'What changed since Stage 5', caption: 'The servers are no longer one box you log in to.',
      beforeAscii: `BEFORE (Stage 5)
┌───────────────────────────────┐
│ one VPS, a compose stack      │
│ database in a container       │
│ you patch, back up, fail over │
│ one failure = everything down │
└───────────────────────────────┘`,
      afterAscii: `AFTER (Stage 6)
┌────────────────────────────────────────┐
│ private network, public only at the LB │
│ two zones, a managed database          │
│ chained guest lists (security groups)  │
│ health checks route around failures    │
└────────────────────────────────────────┘`,
    },
  ],
  labs: LABS_6,
  extraTables: [
    {
      id: 'stage6-command-map', title: 'The Stage 6 toolbox in plain English', columns: ['Command', 'What it does', 'Trap'],
      rows: [
        ['VAR=$(aws ... --query X --output text)', 'Run a command and keep one value (an id) in a variable.', 'Variables live only in this terminal tab.'],
        ['aws ec2 create-vpc / create-subnet', 'The city and its districts.', 'A subnet must sit inside the VPC range and must not overlap another subnet.'],
        ['create-route --gateway-id igw- / --nat-gateway-id nat-', 'A road map: public goes to the gate, private goes out through NAT.', 'A NAT gateway in a private subnet leaves everything with no way out.'],
        ['authorize-security-group-ingress --source-group', 'Put a bouncer\'s group on another bouncer\'s list.', 'Chain by group; 0.0.0.0/0 on a database group is a hole in the wall.'],
        ['aws rds create-db-instance --multi-az --storage-encrypted', 'A managed database with a standby and encrypted disks.', 'The endpoint exists only after it is available; use wait.'],
        ['aws elbv2 create-target-group --health-check-path', 'How the gate decides a showroom is alive.', 'A path the app does not serve makes every target unhealthy.'],
        ['aws ssm start-session ... command="nc -zv HOST 5432"', 'Run one command inside a private instance.', 'Timeout = silent firewall drop; refused = nothing listening.'],
        ['aws s3 presign --expires-in 900', 'A timed pass for one object.', 'The pass is only as safe as its expiry and the bucket policy.'],
      ],
    },
  ],
  chaosLabs: CHAOS_6,
  painPointTable: {
    id: 'stage6-pain', title: 'Pain points that unlock Stage 7', columns: ['#', 'Pain', 'Root Cause', 'Why Stage 6 Still Isn\'t Enough'],
    rows: [
      ['P6.1', 'Deploy = SSH into instances, docker pull, docker run by hand on each. A human-managed fleet.', 'No automation from git to running container.', 'Need CI/CD.'],
      ['P6.2', 'A developer\'s broken commit ships to production at 6 PM Friday and users discover it.', 'No automated tests or security scans gating deploys.', 'Need pipeline quality gates.'],
      ['P6.3', '"Which version is actually running in prod?" Nobody knows; images are tagged latest everywhere.', 'No immutable, traceable artifact tagging.', 'Need Git-SHA tagging and pipeline provenance.'],
      ['P6.4', 'Rollback = SSH in, guess which old image, pray.', 'No automated rollback on failed health checks.', 'Need deploy automation with smoke-test rollback.'],
    ],
  },
  cheatSheet: {
    id: 'stage6-cheatsheet', title: 'Stage 6 cheat sheet: the city in plain English', columns: ['Item', 'What it is (plain English)', 'Where you see it', 'Trap'],
    rows: [
      ['VPC 10.20.0.0/16', 'The walled city.', 'aws ec2 describe-vpcs', 'Pick a range that does not clash with your other networks.'],
      ['Public / private subnet', 'Showroom / factory. Public = its route table leads to the internet gateway.', 'describe-route-tables', 'Private instances need a NAT route to fetch updates.'],
      ['sg-alb > sg-app > sg-rds', 'The chained guest lists.', 'describe-security-groups', 'No 0.0.0.0/0 on app or database groups.'],
      ['RDS endpoint', 'The warehouse address (private).', 'describe-db-instances', 'A timeout from the app means the guest list, not DNS.'],
      ['Target group health', 'What the gate thinks of each showroom.', 'describe-target-health', 'Unhealthy with ResponseCodeMismatch = the check path does not exist.'],
      ['HikariCP metrics', 'The scooter fleet.', 'curl localhost:8080/actuator/metrics/hikaricp.connections.active', 'Active pinned at max plus pending growing = a leak.'],
      ['Presigned URL', 'A timed visitor pass.', 'aws s3 presign', 'Keep the expiry short.'],
    ],
  },
  unlockGate: {
    description: 'To open Stage 7: finish all three labs, reproduce and fix Chaos 6.1 (the guest list), pass the quiz, and show the shop healthy behind the load balancer with its instances on private addresses.',
    requiredLabIds: LABS_6.map((l) => l.id),
    requiredChaosIds: ['chaos-6-1'],
    checks: [
      { id: 'gate-healthy', label: 'Ask the load balancer: describe-target-health shows the targets healthy', commandPattern: '^aws\\s+elbv2\\s+describe-target-health\\b', rule: out('healthy') },
      { id: 'gate-private', label: 'Show an app instance has no public IP (describe-instances ... PublicIpAddress prints None)', commandPattern: '^aws\\s+ec2\\s+describe-instances\\b.*PublicIpAddress', rule: out('None') },
    ],
    quiz: {
      id: 'quiz-6', title: 'Stage 6 check-in', passMark: 0.8,
      questions: [
        { id: 'q1', prompt: 'What makes a subnet "public"?', options: ['Its name starts with public', 'Its route table sends 0.0.0.0/0 to an internet gateway', 'It has more addresses', 'It is in the first zone'], answerIndex: 1, explanation: 'Public is not a label: it is a route to the internet gateway (plus public IPs for the machines).' },
        { id: 'q2', prompt: 'The app cannot reach the database and the error says "timed out". What does that signature usually mean?', options: ['The database is not installed', 'A firewall (security group) silently dropped the traffic', 'The password is wrong', 'The disk is full'], answerIndex: 1, explanation: 'Refused means the host answered and nothing listens. A timeout means nothing answered at all: the classic silent drop.' },
        { id: 'q3', prompt: 'Why does sg-rds list sg-app as its source instead of a CIDR range?', options: ['It is faster', 'Only members of the app group may knock; instances can change addresses and the rule still holds', 'CIDR ranges are not allowed', 'It saves money'], answerIndex: 1, explanation: 'A group reference follows the instances; a range would admit whoever happens to have an address in it.' },
        { id: 'q4', prompt: 'API requests fail with "Connection is not available, request timed out after 30000ms" while CPU is normal. What do you check first?', options: ['The DNS records', 'hikaricp.connections.active against the pool maximum, and pending', 'The disk space', 'The TLS certificate'], answerIndex: 1, explanation: 'Active pinned at the maximum with pending growing is a connection leak or a pool that is too small.' },
        { id: 'q5', prompt: 'Half of the requests to the load balancer return 502 after one instance died. What fixes it for good?', options: ['Restart the load balancer', 'A health check on a page the app serves, sensible thresholds, and removing the dead target', 'A bigger instance', 'A second load balancer'], answerIndex: 1, explanation: 'The gate must know which showroom is alive: a working health check path lets it route around the failure.' },
      ],
    },
  },
}

validateStage(STAGE_6)
