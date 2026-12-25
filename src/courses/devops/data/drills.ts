// Optional break-fix drills from the spec's master catalog (BF-xx). They appear after a stage's chaos labs and never gate progress.
import { DOCKERFILE_SHOP } from '../engine/stage4world'
import type { ChaosIncident, CourseStage, LabStep } from '../types'

const out = (...args: string[]): LabStep['validation'] => ({ kind: 'output-contains-all', args })
const step = (instruction: string, command: string, validation: LabStep['validation']): LabStep => ({ instruction, command, validation, hintAfterAttempts: 2, hintText: command })
const RUN_APP = 'cd /opt/myapp && java -jar app.jar'
const START_APP = 'cd /opt/myapp && nohup java -jar app.jar > app.log 2>&1 &'
const HEALTH = 'curl -s http://localhost:8080/api/health'
const APP_RUN = 'docker run -d --name shop-app --network shopnet -p 8080:8080 -e DB_URL=jdbc:postgresql://db:5432/shopdb -e DB_USER=shopuser -e DB_PASSWORD=ShopPass123! shop:1.0'

export const DRILLS: Record<number, ChaosIncident[]> = {
  1: [
    {
      id: 'bf-06', title: 'Drill BF-06: The Room That Was Never Built', injectionScript: 'missingDatabase()',
      symptom: 'The app dies at startup. PostgreSQL is running and the password is right.',
      imagineAnalogy: 'The new cook walks to the stockroom to fill a shelf, and there is no such room in the building.',
      diagnosticTrail: [
        step('Log in to the server, then start the app in the foreground and read why it dies.', RUN_APP, out('database "shopdb" does not exist')),
        step('List the databases that do exist.', 'sudo -u postgres psql -l', out('postgres', 'template1')),
      ],
      exactFix: [
        step('Create the database and give it to the shop user.', 'sudo -u postgres psql -c "CREATE DATABASE shopdb OWNER shopuser;"', out('CREATE DATABASE')),
        step('Start the app again, detached.', START_APP, { kind: 'process-running', pattern: 'java -jar app\\.jar' }),
        step('Ask the app how it feels.', HEALTH, out('UP')),
      ],
      lesson: 'A running database server is not the database your app asks for. psql -l shows what really exists.', relatedScenarios: ['BF-06'],
    },
    {
      id: 'bf-07', title: 'Drill BF-07: The Pantry Key on the Warehouse Door', injectionScript: 'wrongPassword()',
      symptom: 'The app dies at startup with "password authentication failed". Nobody touched the app.',
      imagineAnalogy: 'Someone changed the warehouse lock. The cook still carries the old key.',
      diagnosticTrail: [
        step('Log in to the server, then start the app in the foreground and read the error.', RUN_APP, out('password authentication failed', 'shopuser')),
        step('Which password does the app send?', 'cat /opt/myapp/application.properties', out('spring.datasource.password')),
        step('Try that login by hand, without the app. When asked, type the password from that file.', "psql -h localhost -U shopuser -d shopdb -c 'select 1'", out('password authentication failed')),
      ],
      exactFix: [
        step('The database has the wrong password. Set it to what the app sends.', `sudo -u postgres psql -c "ALTER USER shopuser WITH PASSWORD 'ShopPass123!';"`, out('ALTER ROLE')),
        step('Start the app again, detached.', START_APP, { kind: 'process-running', pattern: 'java -jar app\\.jar' }),
        step('Ask the app how it feels.', HEALTH, out('UP')),
      ],
      lesson: 'Test the login with psql first. It tells you in seconds whether the app or the database holds the wrong secret.', relatedScenarios: ['BF-07'],
    },
  ],
  2: [
    {
      id: 'bf-19', title: 'Drill BF-19: The Staff Door Facing the Street', injectionScript: 'exposedPort()',
      symptom: 'Everything works, but a security scan reports port 8080 open to the internet.',
      imagineAnalogy: 'Guests should come through reception. Someone propped open the kitchen door onto the street.',
      diagnosticTrail: [
        step('You are on your laptop (type exit first if you are logged in). Knock on port 8080 from outside, skipping nginx.', 'curl -s -m 5 http://203.0.113.10:8080/api/health', out('UP')),
        step('Log in to the server and read the guest list.', 'sudo ufw status', out('8080', 'ALLOW')),
      ],
      exactFix: [
        step('Remove the rule that lets strangers reach the app directly.', 'sudo ufw delete allow 8080/tcp', out('Rule deleted')),
        step('Read the list again: only 22, 80 and 443 remain.', 'sudo ufw status', out('22', '80', '443')),
        step('Reception still works: ask through nginx.', 'curl -s https://shop.example.com/api/health', out('UP')),
      ],
      lesson: 'Only the reverse proxy should face the internet. Check from outside, not only from the server itself.', relatedScenarios: ['BF-19'],
    },
  ],
  4: [
    {
      id: 'bf-34', title: 'Drill BF-34: Two Ships, One Dock', injectionScript: 'portTaken()',
      symptom: 'The new shop container will not start: the port is already allocated.',
      imagineAnalogy: 'A forgotten ship is still tied up at dock 8080. The new one cannot moor there.',
      diagnosticTrail: [
        step('Log in to the server and launch the shop container.', APP_RUN, out('port is already allocated')),
        step('Who holds dock 8080?', 'docker ps', out('old-shop', '8080')),
      ],
      exactFix: [
        step('Remove the forgotten container.', 'docker rm -f old-shop', out('old-shop')),
        step('The failed attempt left a container with the same name behind. Remove it too.', 'docker rm -f shop-app', out('shop-app')),
        step('Launch the shop again.', APP_RUN, { kind: 'port-listening', expected: 8080 }),
      ],
      lesson: 'One host port, one container. docker ps shows who owns it, and a failed docker run still leaves its container behind.', relatedScenarios: ['BF-34'],
    },
    {
      id: 'bf-36', title: 'Drill BF-36: The Dock Master Master Keys', injectionScript: 'runsAsRoot()',
      symptom: 'The security scan flags the image: the app runs as root.',
      imagineAnalogy: 'Every dock worker was handed the harbour master’s key ring.',
      diagnosticTrail: [
        step('Log in to the server and ask the image who it runs as.', 'docker run --rm shop:1.0 id', out('uid=0(root)')),
        step('Read the packing manual and look for a USER line.', 'cat /home/ubuntu/shop-app/Dockerfile', out('FROM', 'ENTRYPOINT')),
      ],
      exactFix: [
        { ...step('Add an unprivileged user to the manual. Paste it, Ctrl+O, Ctrl+X.', 'nano /home/ubuntu/shop-app/Dockerfile', { kind: 'state-equals', pattern: 'x.d.dockerNonRoot', expected: true }), snippet: { title: 'Dockerfile', text: DOCKERFILE_SHOP } },
        step('Pack the image again.', 'cd /home/ubuntu/shop-app && docker build -t shop:1.0 .', out('naming to docker.io/library/shop:1.0')),
        step('Ask again who it runs as.', 'docker run --rm shop:1.0 id', out('(app)')),
      ],
      lesson: 'Add a USER line. If an attacker gets into the app, they should not also get root.', relatedScenarios: ['BF-36'],
    },
  ],
}

/** The stage as learners see it: its own chaos labs, then the drills. The unlock gate still asks only for the original ones. */
export const withDrills = (s: CourseStage): CourseStage => ({ ...s, chaosLabs: [...s.chaosLabs, ...(DRILLS[s.number] ?? [])] })
