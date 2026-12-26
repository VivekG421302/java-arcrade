import type { CourseId } from './content'

// Module tests: 4 MCQ + 1 code question each (so 4/5 = 80% passes). Drawn from each module's content.
export type TestQ =
  | { type: 'mcq'; q: string; opts: string[]; answer: number; why: string }
  | { type: 'code'; q: string; code: string; lang: string; accept: string[]; why: string }

const mcq = (q: string, opts: string[], answer: number, why: string): TestQ => ({ type: 'mcq', q, opts, answer, why })

export const JAVA_TESTS: Record<number, TestQ[]> = {
  1: [
    mcq('Which problem did the first version of Java (Oak, 1991) set out to solve?', ['A program written for one device chip had to be rewritten for every other chip', 'Websites were too slow to load', 'Databases had no common query language', 'Memory was too expensive'], 0, 'Java compiles to neutral bytecode that a small translator (the JVM) on each device understands: one program, any machine.'),
    mcq('What neutral code does the Java compiler produce so one program can run on many machines?', ['Bytecode', 'x86 machine code', 'Assembly text', 'Source maps'], 0, 'The JVM loads and runs bytecode; the JIT compiler later turns the hot parts into fast machine code.'),
    mcq('What did Spring and Hibernate each set out to fix after the EJB years?', ['Spring: heavy, hard-to-test EJB. Hibernate: endless hand-written SQL for saving objects', 'Spring: slow databases. Hibernate: missing generics', 'Spring: applet security. Hibernate: JSP syntax', 'Both: slow startup of the JVM'], 0, 'Spring uses ordinary objects wired by a container (dependency injection); Hibernate maps objects to tables and writes the SQL.'),
    mcq('Java EE moved to the Eclipse Foundation but could not keep the “javax” name. What did the packages become?', ['jakarta', 'javax2', 'eclipse', 'jee'], 0, 'Spring Boot 3 and Hibernate 6 followed with jakarta.* packages.'),
    { type: 'code', q: 'This starts a cheap thread type designed for servers with huge numbers of waiting requests. What is it called (one word)?', lang: 'java', code: 'Thread.ofVirtual().start(() -> handle(request));', accept: ['virtual'], why: 'Virtual threads (final in Java 21) let simple blocking code serve many users without one costly OS thread each.' },
  ],
  2: [
    mcq('Which release made records final?', ['Java 11', 'Java 14', 'Java 16', 'Java 21'], 2, 'Records arrived as a preview in 14 and became final in 16: a data class in one line.'),
    mcq('Which set contains only LTS (long-term support) releases?', ['8, 11, 17, 21', '9, 10, 12, 13', '8, 12, 17, 20', '11, 15, 19, 22'], 0, 'Companies stay on LTS versions and skip the six-month releases in between.'),
    mcq('In which release did virtual threads become final?', ['Java 17', 'Java 19', 'Java 21', 'Java 24'], 2, 'They were previews in 19 and 20, then final in 21 together with pattern matching for switch.'),
    mcq('Which Java version is the baseline for Spring Boot 3 and Hibernate 6?', ['Java 8', 'Java 11', 'Java 17', 'Java 21'], 2, 'Java 17 is the common upgrade target from 8 or 11.'),
    { type: 'code', q: 'Which keyword (added in Java 10) lets the compiler work out a local variable’s type?', lang: 'java', code: '___ count = 10;   // the compiler infers int', accept: ['var'], why: 'var removes repeated typing for local variables; the type is still fixed at compile time.' },
  ],
  3: [
    mcq('Why do plain server-side sessions struggle when a site runs on many servers?', ['Servers do not share memory, so server B can forget a login stored on server A', 'Cookies cannot be sent to more than one server', 'Sessions can never expire', 'Browsers block session cookies'], 0, 'That pain led to signed tokens (JWT) that carry the identity with the request.'),
    mcq('What does OAuth give an app instead of your password?', ['A limited key that only works for what you allowed and can be cancelled', 'A copy of your password hash', 'Full access to the account', 'A cookie valid on every site'], 0, 'You approve on the provider’s own page; the app never sees your password.'),
    mcq('On a cache miss, what should the application do?', ['Read the database and save the answer in the cache', 'Return an error', 'Clear the whole cache', 'Wait for the entry to expire'], 0, 'Ask the cache first; on a miss, read the source and store the result with an expiry so it cannot go stale forever.'),
    mcq('Why do very deep pages get slow with page-number (offset) pagination?', ['The database still counts past all earlier rows', 'The JSON response gets larger', 'Indexes are dropped', 'The cache fills up'], 0, 'Offset pages also shift when new rows arrive, which is why cursor (keyset) pagination exists.'),
    { type: 'code', q: 'Which pagination style does this query use? It remembers the last row seen (one word).', lang: 'sql', code: 'SELECT * FROM orders\nWHERE id > :lastId\nORDER BY id\nLIMIT 20;', accept: ['cursor', 'keyset'], why: 'Cursor (keyset) pagination is fast and stable, but you cannot jump straight to page 50.' },
  ],
  4: [
    mcq('What does spring-boot-starter-web bring with it?', ['Spring MVC, Jackson and an embedded Tomcat', 'Hibernate and HikariCP', 'Spring Security and JWT', 'Kafka and Redis clients'], 0, 'That is why you can run a jar with no separate web server.'),
    mcq('What happens as soon as you add spring-boot-starter-security and change nothing else?', ['Every endpoint is locked and a random password is printed at startup', 'Nothing, security is off until configured', 'Only /admin is locked', 'JWT login is created for you'], 0, 'You then define your own SecurityFilterChain and users.'),
    mcq('What does a connection pool such as HikariCP save you from?', ['Opening a slow new database connection for every request', 'Writing SQL', 'Hashing passwords', 'Serialising JSON'], 0, 'It keeps a few connections open and lends them out.'),
    mcq('JJWT is split into three jars. Which one is the engine, needed only at runtime?', ['jjwt-impl', 'jjwt-api', 'spring-boot-starter-web', 'jackson-databind'], 0, 'jjwt-api is what your code calls; jjwt-impl does the work behind the scenes.'),
    { type: 'code', q: 'Which scope fits a JDBC driver that you never compile against?', lang: 'xml', code: '<dependency>\n  <groupId>com.mysql</groupId>\n  <artifactId>mysql-connector-j</artifactId>\n  <scope>___</scope>\n</dependency>', accept: ['runtime'], why: 'The driver is only needed when the app runs, so scope runtime keeps it off the compile classpath.' },
  ],
  5: [
    mcq('In the JWT build, where should the signing secret come from?', ['An environment variable referenced from application.yml', 'A constant inside JwtService', 'The browser', 'The users table'], 0, 'The setting is written as ${JWT_SECRET} so the real secret never lives in the repository.'),
    mcq('Which class reads the Authorization header on each request and sets the logged-in identity?', ['JwtAuthFilter', 'AuthController', 'AppUser', 'ShopApplication'], 0, 'The filter runs before the controller, verifies the token and tells Spring who the caller is.'),
    mcq('Which cache do you start with on a single server before moving to a shared one for many servers?', ['Caffeine', 'Redis', 'A database table', 'Browser localStorage'], 0, 'Caffeine lives inside the JVM; Redis is shared between servers.'),
    mcq('Which pagination style stays fast on very large tables?', ['Cursor (keyset)', 'Deep OFFSET pages', 'Loading everything then slicing', 'Random sampling'], 0, 'Cursor pagination jumps straight to the next rows with an indexed WHERE.'),
    { type: 'code', q: 'JWT APIs keep no server-side session. Which policy value fills the blank?', lang: 'java', code: 'http.sessionManagement(s -> s\n    .sessionCreationPolicy(SessionCreationPolicy.____));', accept: ['stateless'], why: 'STATELESS tells Spring Security never to create or use an HTTP session; each request proves itself with its token.' },
  ],
  6: [
    mcq('What range does the Integer cache cover, making == unreliable for larger numbers?', ['-128 to 127', '0 to 255', '-1024 to 1023', '0 to 127'], 0, 'Beyond that range two boxed Integers with equal values are different objects, so use equals().'),
    mcq('Why must a servlet not keep per-user data in fields?', ['One instance is shared by many request threads', 'Fields are always final', 'The container serialises the fields', 'A new servlet is created per request'], 0, 'The container creates one instance and calls service() on many threads.'),
    mcq('What happens to generic type parameters at runtime?', ['They are erased', 'They are enforced by the JVM', 'They become annotations', 'They are cached'], 0, 'Generics give compile-time safety only; this is type erasure.'),
    mcq('Which JDBC type stops SQL injection and supports batch inserts?', ['PreparedStatement', 'Statement', 'ResultSet', 'DriverManager'], 0, 'Bound parameters are never parsed as SQL.'),
    { type: 'code', q: 'Lookups in this HashMap key fail. Which method must be overridden together with equals()?', lang: 'java', code: 'class Key {\n  int id;\n  @Override public boolean equals(Object o) {\n    return o instanceof Key k && k.id == id;\n  }\n}', accept: ['hashcode'], why: 'HashMap uses hashCode to pick the bucket and equals to find the key; breaking the contract makes keys unfindable.' },
  ],
  7: [
    mcq('Which index type is the default in PostgreSQL?', ['B-tree', 'Hash', 'GIN', 'BRIN'], 0, 'GIN, GiST and BRIN suit text, geometry and huge ordered data.'),
    mcq('What does MVCC make possible?', ['Readers never block writers because rows keep several versions', 'Tables without primary keys', 'Automatic index creation', 'Queries without a planner'], 0, 'Isolation levels then choose how much concurrency anomaly you accept.'),
    mcq('Which command shows what a query actually did, with real timings?', ['EXPLAIN ANALYZE', 'EXPLAIN', 'VACUUM', 'CREATE INDEX'], 0, 'EXPLAIN shows the planned route; ANALYZE runs it and reports what happened.'),
    mcq('What does VACUUM clean up?', ['Dead row versions left behind by updates', 'Unused indexes', 'Old log files only', 'Duplicate rows'], 0, 'Without it tables bloat with dead rows.'),
    { type: 'code', q: 'What kind of function is AVG(...) OVER (...) — one that calculates across rows without collapsing them (one word)?', lang: 'sql', code: 'SELECT name, salary,\n       AVG(salary) OVER (PARTITION BY dept) AS dept_avg\nFROM emp;', accept: ['window'], why: 'Window functions keep every row and add a calculated column, like a running balance on a statement.' },
  ],
  8: [
    mcq('Why does a @Transactional method called from another method in the same class not get its own transaction behaviour?', ['The self-call skips the proxy', 'Spring forbids it', 'The method must be static', 'Transactions only work on controllers'], 0, 'Spring adds transactions by wrapping beans in proxies, and an internal call never goes through the proxy.'),
    mcq('Which injection style is preferred in Spring?', ['Constructor injection', 'Field injection', 'Setter injection only', 'new inside the class'], 0, 'It allows final fields and makes dependencies explicit.'),
    mcq('Which Hibernate entity state is tracked and written on flush?', ['Managed', 'Transient', 'Detached', 'Removed'], 0, 'Dirty checking only applies to managed entities in the persistence context.'),
    mcq('How does optimistic locking detect a conflict?', ['A @Version column is checked and the update fails on mismatch', 'The row is locked up front', 'The table is locked', 'Two sessions are not allowed'], 0, 'Pessimistic locking blocks others up front; optimistic locking fails the late writer.'),
    { type: 'code', q: 'Which keyword fixes the N+1 problem by loading the items in the same query?', lang: 'java', code: '@Query("select o from Order o JOIN ____ o.items")\nList<Order> findAllWithItems();', accept: ['fetch'], why: 'JOIN FETCH (or an entity graph) loads the association together with the parent instead of one extra query per row.' },
  ],
  9: [
    mcq('What does Spring Boot auto-configuration look at to decide which beans to create?', ['What is on the classpath and in your config', 'The file names in src/test', 'The Git history', 'Environment colour'], 0, 'Starters bring the dependencies; auto-configuration reacts to them.'),
    mcq('Which annotation binds application.yml values to a typed class?', ['@ConfigurationProperties', '@Component', '@Bean', '@Autowired'], 0, 'Profiles and environment variables then change values without rebuilding.'),
    mcq('Where should API errors be turned into responses in one place?', ['@ControllerAdvice', 'Each controller method', 'The repository', 'A servlet listener'], 0, 'RFC 7807 gives those errors a standard JSON shape.'),
    mcq('Which three signals make up observability?', ['Logs, metrics and traces', 'Tests, builds and releases', 'Heap, stack and metaspace', 'Beans, scopes and profiles'], 0, 'Logs say what happened, metrics say how much, traces say where time went.'),
    { type: 'code', q: 'Which annotation on the parameter triggers bean validation?', lang: 'java', code: 'public ResponseEntity<?> register(\n    @RequestBody @____ RegisterRequest r) { ... }', accept: ['valid'], why: '@Valid checks the input before any logic runs; a bad request is answered with 400.' },
  ],
  10: [
    mcq('Which Spring Boot version moved javax packages to jakarta?', ['Spring Boot 3', 'Spring Boot 1', 'Spring Boot 2.0', 'Spring Boot 2.7'], 0, 'This is the biggest mechanical change in a legacy-to-modern migration.'),
    mcq('What is the incident checklist order?', ['Metrics, logs, thread/heap dumps, fix, blameless review', 'Fix, logs, metrics, dumps, review', 'Restart, fix, review, logs, metrics', 'Review, dumps, fix, metrics, logs'], 0, 'Observe before you change anything, and learn from it afterwards without blame.'),
    mcq('Which pair belongs to the Java 8 to 21 modernisation?', ['Records and virtual threads', 'Applets and the Security Manager', 'JSP and EJB', 'Struts and Hibernate 3'], 0, 'Text blocks, records and virtual threads are the headline wins of moving from 8 to 21.'),
    mcq('In the capstone, which milestone adds Hibernate, the N+1 fix and optimistic locking?', ['The second one', 'The first one (JDBC CRUD)', 'The third one (Boot REST)', 'None of them'], 0, 'Milestone 1 is JDBC with pooling and indexes; milestone 3 is Boot REST, validation, Actuator, Flyway and the outbox.'),
    { type: 'code', q: 'After upgrading to Spring Boot 3, which package prefix replaces javax in this import (one word)?', lang: 'java', code: 'import javax.persistence.Entity;', accept: ['jakarta'], why: 'javax.persistence became jakarta.persistence.' },
  ],
  11: [
    mcq('Which servlet method runs once for every request?', ['service()', 'init()', 'destroy()', 'load()'], 0, 'init() runs once at the start and destroy() once at shutdown.'),
    mcq('How many states does a Java thread move between?', ['4', '5', '6', '7'], 2, 'NEW, RUNNABLE, BLOCKED, WAITING, TIMED_WAITING and TERMINATED.'),
    mcq('What does close() do on a pooled database connection?', ['Returns it to the pool', 'Closes the socket for good', 'Rolls back and deletes the pool', 'Nothing at all'], 0, 'The pool opens a connection once, lends it many times and replaces it when old.'),
    mcq('In PostgreSQL an UPDATE writes a new row version. What later removes the old one?', ['VACUUM', 'COMMIT', 'The client driver', 'EXPLAIN'], 0, 'Readers keep seeing the old version until nobody needs it.'),
    { type: 'code', q: 'After persist(), which of the four entity states is the order in (one word)?', lang: 'java', code: 'em.persist(order);   // order is now ___', accept: ['managed'], why: 'Hibernate tracks and saves changes only for managed entities; flush writes them to the database.' },
  ],
  12: [
    mcq('A ThreadPoolExecutor has core size 4, maximum size 8 and an unbounded queue. How many threads will it ever run?', ['4', '8', '12', 'As many as there are queued tasks'], 0, 'Extra threads start only when the queue is full. An unbounded queue never fills, so the maximum is never used.'),
    mcq('What does a virtual thread do when it makes a blocking call, such as waiting for a socket?', ['It unmounts, and its carrier thread runs another virtual thread', 'It blocks its carrier thread until the data arrives', 'It turns into a platform thread', 'It keeps spinning until the data arrives'], 0, 'Parking releases the carrier, which is why one small pool of real threads can serve huge numbers of waiting tasks.'),
    mcq('From which Java version does blocking inside a synchronized block no longer pin a virtual thread?', ['Java 17', 'Java 21', 'Java 24', 'Java 8'], 2, 'JEP 491 delivered this in Java 24. Native code can still pin, and the JFR event jdk.VirtualThreadPinned shows it.'),
    mcq('Thousands of virtual threads call a payment service that allows only 50 calls at a time. What is the right way to limit them?', ['A Semaphore with 50 permits', 'A pool of 50 virtual threads', 'Make every call synchronized', 'A volatile counter'], 0, 'Virtual threads are not pooled. A Semaphore limits concurrency, and a waiting virtual thread is cheap.'),
    { type: 'code', q: 'Which CompletableFuture method flattens a step that itself returns a future (one word)?', lang: 'java', code: 'CompletableFuture<Integer> score = user.___(\n    u -> CompletableFuture.supplyAsync(() -> fetchScore(u), io));', accept: ['thencompose'], why: 'thenApply would give a future inside a future. thenCompose unwraps it into one future.' },
  ],
}

export const RUST_TESTS: Record<number, TestQ[]> = {
  1: [
    mcq('In what order are local variables dropped when a scope ends?', ['Reverse order of declaration', 'Order of declaration', 'Random order', 'Largest value first'], 0, 'Locals drop in reverse declaration order, while the fields of a struct drop in declaration order. Both are deterministic: there is no garbage collector.'),
    mcq('Which of these is a fat pointer (a data pointer plus extra metadata)?', ['&[T] (a slice reference)', '&i32', 'Box<i32>', '*const u8'], 0, 'Slices carry a length and trait objects (dyn Trait) carry a vtable pointer next to the data pointer, so both are twice the size of a thin pointer.'),
    mcq('Which borrowing rule does the compiler enforce at any one moment?', ['Either one &mut T or any number of &T, never both', 'Any number of &mut T together', 'Exactly one &T at a time', 'One &T and one &mut T together'], 0, 'This exclusivity is what prevents data races and iterator invalidation at compile time.'),
    mcq('Which smart pointer lets you break a reference cycle between Rc values?', ['Weak<T>', 'Box<T>', 'Cell<T>', 'Cow<T>'], 0, 'Weak does not keep the value alive. Upgrade it to an Rc when you need access; it returns None once the value is gone.'),
    { type: 'code', q: 'Which std::mem function moves the value out of a field and leaves a default in its place (one word)?', lang: 'rust', code: 'let old = std::mem::___(&mut self.buffer);', accept: ['take'], why: 'mem::take replaces the value with Default::default() and returns the old one, so you can move out of a borrowed field. mem::replace lets you choose the placeholder.' },
  ],
  2: [
    mcq('What does the ? operator do when it meets an Err?', ['Returns early from the function with the error, converted through From', 'Panics with the error message', 'Ignores the error and continues', 'Retries the call once'], 0, 'On Ok it unwraps the value; on Err it returns early after calling From::from to convert the error type.'),
    mcq('A match on an enum is missing one variant and has no wildcard arm. What happens?', ['A compile error: matches must be exhaustive', 'A runtime panic when that variant appears', 'The missing variant is ignored', 'A warning only'], 0, 'Exhaustiveness checking is why adding an enum variant shows you every place that needs updating.'),
    mcq('Which crate is the usual choice for typed errors in a library, and which for an application?', ['thiserror for libraries, anyhow for applications', 'anyhow for libraries, thiserror for applications', 'serde for both', 'tracing for both'], 0, 'Libraries expose precise error enums callers can match on; applications mostly need context and a readable report.'),
    mcq('Why is Option<&T> the same size as &T?', ['The null pointer is used for None (niche optimisation)', 'Option is always free', 'Rust stores the tag in the heap', 'It is not the same size'], 0, 'A reference can never be null, so None can use that unused bit pattern and no extra tag is needed.'),
    { type: 'code', q: 'Which Option method converts it into a Result with the error you give (write the method name, e.g. ok_something)?', lang: 'rust', code: 'let user = users.get(&id).___(AppError::NotFound)?;', accept: ['okor'], why: 'ok_or turns None into Err(...). Use ok_or_else when building the error is expensive, so the closure only runs on the failure path.' },
  ],
  3: [
    mcq('What do the marker traits Send and Sync mean?', ['Send: may be moved to another thread. Sync: &T may be shared between threads', 'Send: can be copied. Sync: can be cloned', 'Send: is heap allocated. Sync: is stack allocated', 'Send: can be printed. Sync: can be compared'], 0, 'The compiler derives them automatically. Rc is neither, which is why it cannot cross threads; Arc can.'),
    mcq('A thread panics while holding a std::sync::Mutex. What happens to the next lock() call?', ['It returns an Err because the mutex is poisoned', 'It deadlocks forever', 'It succeeds and nothing is recorded', 'The program aborts'], 0, 'Poisoning warns you that the protected data may be half-updated. You can still recover the guard from the error if that is safe.'),
    mcq('Which pair of orderings publishes data written before a flag, so another thread sees it after reading the flag?', ['Release on the store, Acquire on the load', 'Relaxed on both', 'Acquire on the store, Release on the load', 'No ordering is needed on x86'], 0, 'Release makes earlier writes visible to the thread that Acquire-loads the same value. Relaxed gives atomicity only, with no ordering of other memory.'),
    mcq('What does std::sync::mpsc stand for?', ['Multi-producer, single-consumer', 'Many pointers, shared counter', 'Mutex pool, shared cache', 'Message passing, safe channels'], 0, 'Clone the Sender for more producers; there is exactly one Receiver. Use crossbeam or tokio channels for other shapes.'),
    { type: 'code', q: 'Which function lets spawned threads borrow local variables, because they are all joined before it returns (one word)?', lang: 'rust', code: 'std::thread::___(|s| {\n    s.spawn(|| println!("{:?}", data));\n});', accept: ['scope'], why: 'thread::scope proves that every spawned thread finishes before the borrowed data goes away, so no Arc or move is needed.' },
  ],
  4: [
    mcq('What does a Future do until something polls it?', ['Nothing: futures are lazy', 'It runs immediately on a new thread', 'It starts and pauses at the first await', 'It blocks the caller'], 0, 'Creating a future only builds a state machine. The executor drives it by calling poll.'),
    mcq('What does poll return when the future is not ready yet?', ['Poll::Pending, after arranging for the Waker to be called later', 'Poll::Ready(None)', 'An Err value', 'It blocks until ready'], 0, 'The future stores the Waker from its Context and wakes it when progress is possible, so the executor does not busy-wait.'),
    mcq('Why does Pin exist?', ['A future may hold references into itself, so it must not move once polled', 'It makes futures run faster', 'It forces futures onto the heap', 'It replaces Send'], 0, 'async blocks compile to self-referential state machines. Pin promises the value will not move in memory.'),
    mcq('How should CPU-heavy or blocking code be run from async code on Tokio?', ['tokio::task::spawn_blocking', 'Call it directly inside the async fn', 'std::thread::sleep between awaits', 'Add more .await points'], 0, 'Blocking a worker thread stalls every task scheduled on it. spawn_blocking uses a separate thread pool.'),
    { type: 'code', q: 'An async fn compiles into a state machine that implements which trait (one word)?', lang: 'rust', code: 'fn fetch() -> impl ___<Output = u8> {\n    async { 7 }\n}', accept: ['future'], why: 'Every async block or fn returns an anonymous type that implements Future. await simply polls it to completion.' },
  ],
  5: [
    mcq('Which extractor must come last in an Axum handler signature?', ['The one that consumes the request body, such as Json<T>', 'State<T>', 'Path<T>', 'Query<T>'], 0, 'The body can only be read once. Extractors that read headers or the URL can appear before it.'),
    mcq('Which two methods make up the core of the tower::Service trait?', ['poll_ready and call', 'start and stop', 'get and set', 'send and receive'], 0, 'poll_ready signals back-pressure and call handles one request. A Layer wraps a Service in another Service.'),
    mcq('Which serde attribute turns snake_case fields into camelCase JSON keys?', ['#[serde(rename_all = "camelCase")]', '#[serde(camel)]', '#[derive(CamelCase)]', '#[serde(flatten)]'], 0, 'It is applied once on the struct or enum, so you do not rename every field by hand.'),
    mcq('Why put tracing as the outermost layer of the middleware stack?', ['So every request is logged, including those rejected by auth, rate limiting or timeouts', 'Because it is the fastest layer', 'Because layers run in random order', 'So that it can modify the response body'], 0, 'The usual order is trace, auth, rate limit, timeout, then the handler. Outer layers see everything that inner layers decide.'),
    { type: 'code', q: 'Which extractor type gives a handler access to shared application state (type name)?', lang: 'rust', code: 'async fn list(___(state): ___<AppState>) -> impl IntoResponse { /* ... */ }', accept: ['state'], why: 'State<AppState> is cloned out of the router, usually holding a connection pool and configuration behind Arc.' },
  ],
  6: [
    mcq('What does the sqlx::query! macro check at compile time?', ['The SQL and the column types against a real database or saved metadata', 'Only that the string is valid UTF-8', 'Nothing, it is a runtime check', 'Only that the connection pool exists'], 0, 'It needs DATABASE_URL while compiling, or offline metadata produced by cargo sqlx prepare so CI can build without a database.'),
    mcq('A request holds a pooled connection while it calls a slow external API. What is the likely result under load?', ['Pool exhaustion: other requests wait for a connection', 'Faster queries', 'Automatic pool growth', 'Nothing, pools are unlimited'], 0, 'Acquire late, release early, and keep slow non-database work outside the borrowed connection.'),
    mcq('What is the safe way to rename a column with zero downtime?', ['Expand/contract: add the new column, migrate data and code, then drop the old one', 'Rename it in one migration and deploy', 'Stop the app and run ALTER TABLE', 'Drop and recreate the table'], 0, 'Old and new application versions run together during a rollout, so both schemas must work at the same time.'),
    mcq('How does SQLx differ from Diesel?', ['SQLx is async and uses raw SQL checked at compile time; Diesel is a query DSL (synchronous by default)', 'SQLx is an ORM with a query DSL; Diesel runs raw SQL', 'They are identical', 'Diesel is async only'], 0, 'SQLx keeps SQL visible and verified. Diesel builds queries in Rust types and adds a schema layer.'),
    { type: 'code', q: 'Which macro embeds the migration files into the binary so they can be run at startup (one word)?', lang: 'rust', code: 'sqlx::___!("./migrations").run(&pool).await?;', accept: ['migrate'], why: 'sqlx::migrate! reads the migrations directory at compile time; .run applies any that are pending.' },
  ],
  7: [
    mcq('What is the difference between a tracing span and an event?', ['A span covers a period of work with its own context; an event is a single moment inside it', 'They are the same thing', 'A span is a metric and an event is a log file', 'Events cover a duration, spans do not'], 0, 'Fields recorded on a span are attached to every event inside it, which is how request IDs follow async code.'),
    mcq('Why should you avoid labels such as user_id on Prometheus metrics?', ['High cardinality creates a time series per value and exhausts memory', 'Labels are not supported', 'They slow the compiler', 'They are insecure by default'], 0, 'Keep label values to small bounded sets such as route, method and status class. Put per-user detail in logs and traces.'),
    mcq('What does tokio-console need in the application build?', ['console-subscriber and the tokio_unstable cfg flag', 'Only a debug build', 'A running Docker daemon', 'The jemalloc allocator'], 0, 'RUSTFLAGS="--cfg tokio_unstable" enables the runtime instrumentation that the console reads.'),
    mcq('What does cargo-chef speed up in Docker builds?', ['It caches the compiled dependency layer so only your code rebuilds', 'It removes the need for Cargo.lock', 'It compresses the final image', 'It runs tests in parallel'], 0, 'It builds a recipe from the manifests, compiles dependencies once as a cached layer, then compiles your source on top.'),
    { type: 'code', q: 'Which libc does this target triple use to produce a fully static Linux binary that runs in a scratch image (one word)?', lang: 'bash', code: 'rustup target add x86_64-unknown-linux-___', accept: ['musl'], why: 'musl links libc statically. Pair it with rustls to avoid OpenSSL, and watch DNS behaviour and allocator performance.' },
  ],
}

export const POSTGRES_TESTS: Record<number, TestQ[]> = {
  1: [
    mcq('Which process listens for new connections and forks one backend process for each of them?', ['The postmaster', 'The checkpointer', 'The WAL writer', 'The autovacuum launcher'], 0, 'The postmaster never runs user SQL. It checks pg_hba.conf, forks a backend for the client and supervises the background workers, so one session crashing does not take the others down.'),
    mcq('What is the write-ahead logging (WAL) rule?', ['A change is written to the log before the data file is changed', 'The data file is written first and the log is written later', 'The log is only written once a day', 'The log replaces the data files'], 0, 'Because the log reaches disk first, PostgreSQL can replay it after a crash and reopen without losing committed work.'),
    mcq('Which background process periodically writes dirty pages from shared buffers to the data files?', ['The checkpointer', 'The postmaster', 'The stats collector', 'The backend that ran the query'], 0, 'A checkpoint flushes dirty pages and marks a point from which crash recovery can start, so recovery stays short.'),
    mcq('Which file decides which clients may connect from which addresses, and how they must authenticate?', ['pg_hba.conf', 'postgresql.conf', 'pg_ident.conf', 'PG_VERSION'], 0, 'pg_hba.conf (host-based authentication) is read by the postmaster before any backend exists. postgresql.conf holds the server settings.'),
    { type: 'code', q: 'Which function makes the server re-read its configuration files without a restart (write the function name)?', lang: 'sql', code: "ALTER SYSTEM SET shared_buffers = '1GB';\nSELECT ___();", accept: ['pgreloadconf'], why: 'pg_reload_conf() reloads settings that can change at runtime. A setting such as shared_buffers still needs a full restart before it takes effect.' },
  ],
  2: [
    mcq('Which column type should you choose to store a moment in time?', ['timestamptz', 'timestamp without time zone', 'text', 'date'], 0, 'timestamptz stores the instant in UTC and shows it in each session\'s time zone, so it means the same moment for every user.'),
    mcq('Which constraint stops two bookings for the same room from overlapping in time?', ['An EXCLUDE constraint on a range column', 'A UNIQUE constraint on the room id', 'A CHECK constraint on the room id', 'A NOT NULL constraint'], 0, 'EXCLUDE USING gist (room_id WITH =, during WITH &&) refuses overlapping ranges. For plain types such as int it needs the btree_gist extension.'),
    mcq('Which index type makes a JSONB containment query (the @> operator) fast?', ['GIN', 'Hash', 'BRIN on the row order', 'No index can help'], 0, 'A GIN index on the jsonb column indexes the keys and values inside the documents, so containment and key-exists searches avoid a full table scan.'),
    mcq('A partitioned table is split by created_at. What must a primary key on it include?', ['The partition key column (created_at)', 'Nothing special', 'Only a text column', 'A foreign key to every partition'], 0, 'Each partition enforces its own unique index, so a unique rule across partitions is only possible when it includes the partition key, for example PRIMARY KEY (id, created_at).'),
    { type: 'code', q: 'Which keyword makes the database reject ids supplied by hand (one word)?', lang: 'sql', code: 'CREATE TABLE orders (\n  id bigint GENERATED ___ AS IDENTITY PRIMARY KEY,\n  placed_at timestamptz NOT NULL DEFAULT now()\n);', accept: ['always'], why: 'GENERATED ALWAYS AS IDENTITY refuses manual values unless you say OVERRIDING SYSTEM VALUE. BY DEFAULT allows them, and the old SERIAL type is the legacy way to do this.' },
  ],
}

export const MULESOFT_TESTS: Record<number, TestQ[]> = {
  1: [
    mcq('Which API-led layer exposes the raw capability of one system of record, one-to-one with that system?', ['System API', 'Process API', 'Experience API', 'Gateway API'], 0, 'System APIs wrap a system of record, Process APIs orchestrate several System APIs into a business process, and Experience APIs shape data for one channel.'),
    mcq('Which call is allowed in API-led connectivity?', ['An Experience API calls a Process API', 'An Experience API calls a System API directly', 'A System API calls an Experience API', 'A Process API calls an Experience API'], 0, 'A layer only calls the layer directly below it. Skipping layers works on day one and becomes an unmaintainable dependency graph later.'),
    mcq('Why does a classic ESB scale poorly as an organisational model, even when it scales technically?', ['One shared, centrally owned bus becomes a monolith: changes need shared redeployments and reuse is limited to the bus team', 'It cannot transform XML', 'It cannot route messages', 'It cannot be secured'], 0, 'API-led connectivity treats every integration as a product with its own owner, contract and lifecycle instead.'),
    mcq('Which Mule 4 router implements content-based routing?', ['choice', 'scatter-gather', 'round-robin', 'first-successful'], 0, 'The choice router evaluates its when expressions in order and runs the first match, with otherwise as the fallback.'),
    { type: 'code', q: 'Fill in the router that sends one event to all routes in parallel and aggregates the results (the fan-out/aggregate pattern).', lang: 'xml', code: '<___>\n  <route><flow-ref name="get-customer"/></route>\n  <route><flow-ref name="get-orders"/></route>\n</___>', accept: ['scattergather'], why: 'Scatter-Gather runs every route in parallel and returns the results as a list of messages in route order.' },
  ],
  2: [
    mcq('Which platform component is the enterprise repository where APIs, connectors, fragments and templates are published and discovered?', ['Exchange', 'API Manager', 'Runtime Manager', 'Access Management'], 0, 'Exchange holds versioned assets with a lifecycle and business-group visibility, which is how teams find and reuse each other\'s work.'),
    mcq('Where do you apply policies such as rate limiting or JWT validation to a deployed API without redeploying the app?', ['API Manager', 'Design Center', 'Anypoint Studio', 'Exchange'], 0, 'API Manager registers a lightweight agent in the runtime that enforces policies at request time, so no code change or redeployment is needed.'),
    mcq('Which of these belongs to the data plane (runtime) rather than the control plane?', ['Mule runtime engines, such as CloudHub workers', 'Design Center', 'Exchange', 'Access Management'], 0, 'Design Center, Exchange, API Manager and Access Management are cloud control-plane services. The Mule runtimes that execute your apps are the data plane.'),
    mcq('How should a CI/CD pipeline authenticate to Anypoint Platform?', ['With a Connected App using the client credentials grant', 'With a developer\'s personal username and password', 'With a shared admin password stored in the pom', 'It needs no authentication'], 0, 'Connected Apps with the right scopes survive staff changes and password rotation, which personal credentials do not.'),
    { type: 'code', q: 'Fill in the one-word feature that registers a deployed app against its API instance (lifecycle step 5).', lang: 'text', code: '5. Register via API ___ in API Manager.', accept: ['autodiscovery'], why: 'API Autodiscovery links the running app to its API instance so policies and analytics apply.' },
  ],
  3: [
    mcq('What are the parts of a Mule event?', ['A message (attributes and payload) plus variables', 'Headers, body and session', 'Request, response and error', 'Source, processor and target'], 0, 'The event carries a message made of attributes and payload, plus a map of variables you create with set-variable.'),
    mcq('Which part of a Mule event is read-only?', ['Attributes', 'Payload', 'Variables', 'All three'], 0, 'Attributes are request metadata such as headers and query parameters. To change what goes out, use the connector or response configuration.'),
    mcq('Which thread pool runs a database SELECT by default?', ['The Blocking (I/O) pool', 'The CPU Light pool', 'The CPU Intensive pool', 'None, it runs on the main thread'], 0, 'JDBC calls block, so they run on the blocking pool and keep the small CPU Light pool free for routing and expression work.'),
    mcq('What does minMuleVersion in mule-artifact.json declare?', ['The minimum Mule feature set the app needs; a runtime older than it refuses to deploy the app', 'The one runtime version the app will always run on', 'The newest runtime version the app supports', 'The version of the Mule Maven plugin'], 0, 'It is a minimum, compared as major.minor.patch, and it also selects the feature flags. Which runtime you deploy to is a separate choice.'),
    mcq('How can several Mule apps share one HTTP listener configuration?', ['Put it in a domain project that the apps reference', 'Copy the XML into each app, because apps can see each other\'s classes', 'Put it in a sub-flow', 'It cannot be shared'], 0, 'Each app has an isolated classloader, so shared configuration goes in a mule-domain-project deployed first.'),
    { type: 'code', q: 'Fill in the DataWeave function that generates a fallback correlation ID.', lang: 'xml', code: '<set-variable variableName="correlationId"\n  value="#[attributes.headers[\'x-correlation-id\'] default ___()]"/>', accept: ['uuid'], why: 'uuid() returns a new random ID, used when the caller did not send an x-correlation-id header.' },
  ],
  4: [
    mcq('In RAML 1.0, a response body is written with a media type key. Where does its type go?', ['Indented under the media type key: body, application/json, then type', 'As a sibling of the media type key, at the same indentation', 'At the root of the file, next to title', 'In the baseUri'], 0, 'type belongs to the media type entry. Written as its sibling, a parser reports: Unexpected key type, expecting valid media types.'),
    mcq('Which order matches the API-first workflow?', ['Design, mock, publish, implement, manage', 'Implement, design, publish, mock, manage', 'Publish, implement, mock, design, manage', 'Mock, manage, design, implement, publish'], 0, 'The contract is the source of truth: design it, mock it so consumers can start, publish it to Exchange, implement with APIKit, then manage it in API Manager.'),
    mcq('In the RAML example, pageable and hasRequestId are which RAML feature?', ['Traits', 'Resource types', 'Security schemes', 'Libraries'], 0, 'Traits are reusable pieces of behaviour (query parameters, headers) attached to a method with is. Resource types are parameterised resource patterns such as collection.'),
    mcq('What does APIKit do at runtime before your flow runs?', ['Validates URI parameters, query parameters, headers and body against the spec', 'Deploys the app to CloudHub', 'Encrypts the payload', 'Generates the RAML file'], 0, 'Malformed input is rejected with spec-defined errors, which enforces the contract at the edge.'),
    mcq('A published API needs a breaking change. What is the correct approach?', ['Publish a new major version, such as v2, as a separate Exchange version', 'Edit the stable asset in place', 'Delete the old asset', 'Reuse the same version number'], 0, 'Consumers depend on the stable contract, so breaking changes need a new major version.'),
    { type: 'code', q: 'Fill in the RAML keyword that brings in a published library or fragment.', lang: 'yaml', code: '#%RAML 1.0\ntitle: Orders Process API\n___:\n  typesLib: exchange_modules/acme/types-library/1.0.0/types.raml', accept: ['uses'], why: 'uses imports libraries so types and traits can be reused through a prefix such as typesLib.' },
  ],
  5: [
    mcq('After a scatter-gather with two routes, how do you read the first route\'s result?', ['payload[0].payload', 'payload.route1', 'vars.result0', 'payload[0] is already the raw data'], 0, 'The payload holds one Message object per route, keyed by route position (0, 1, ...), so the data is in each message\'s payload.'),
    mcq('The primary route of a First Successful router gets a 404 from its HTTP call. What does the router do?', ['Treats the error like any other and runs the fallback route', 'Returns the 404 to the caller at once', 'Retries the primary route until it works', 'Skips the fallback because 404 is an answer'], 0, 'http:request raises an error for a 404, and the router moves on after any error in a route, so handle expected answers inside the route.'),
    mcq('Which router fits primary/secondary failover?', ['first-successful', 'round-robin', 'scatter-gather', 'choice'], 0, 'First Successful tries routes in order and stops at the first one that succeeds. Round-robin only spreads load and is not failover.'),
    mcq('Why does an exception inside an async scope never reach the caller\'s error handler?', ['Async runs on a different thread with its own exception handling', 'Async scopes swallow all errors by design of the logger', 'The caller has already returned an HTTP response', 'Async scopes cannot contain connectors'], 0, 'The main flow does not wait for the async block, so use async only for side effects such as audit logging, never for work the response depends on.'),
    mcq('Which construct is designed for very large volumes with chunked processing and failure statistics?', ['A batch job', 'foreach', 'parallel-foreach', 'async'], 0, 'Batch loads records, processes them in steps and reports loaded, processed and failed counts in on-complete.'),
    { type: 'code', q: 'Fill in the attribute that sets how many times the operation is retried.', lang: 'xml', code: '<until-successful ___="5" millisBetweenRetries="2000">\n  <http:request method="POST" path="/payments" config-ref="Payments_HTTP_Request_config"/>\n</until-successful>', accept: ['maxretries'], why: 'until-successful retries with a fixed delay until it succeeds or maxRetries is used up.' },
  ],
  6: [
    mcq('Which separator divides a DataWeave header (directives, vars, functions) from the output expression?', ['---', '===', '###', '///'], 0, 'Everything before the three dashes is header. Everything after is the expression that produces the output.'),
    mcq('Which DataWeave operator gives a fallback when a value is null or missing?', ['default', 'try', 'filter', 'pluck'], 0, 'default covers null and absent values, but it does not catch coercion errors. Use try() or validate first for those.'),
    mcq('How do you read the XML attribute orderId of the root element order?', ['payload.order.@orderId', 'payload.order.orderId', 'payload.order#orderId', 'payload.@order.orderId'], 0, 'Attributes live under the @ selector, while payload.order.orderId would read a child element of the same name.'),
    mcq('A transform fails with "Cannot coerce" because qty arrives as a string. What is the fix?', ['payload.qty as Number', 'payload.qty default 0', 'payload.qty filter 0', 'payload.qty?'], 0, 'default only replaces null or absent values, so an explicit coercion with as is needed.'),
    { type: 'code', q: 'Fill in the function that keeps only the elements matching a condition.', lang: 'dataweave', code: '%dw 2.0\noutput application/json\n---\npayload.items ___ ($.price < 10)', accept: ['filter'], why: 'filter keeps matching elements, and doing it before map shrinks the data the rest of the script touches.' },
  ],
  7: [
    mcq('Why use db:input-parameters instead of concatenating values into the SQL?', ['It prevents SQL injection and lets the database reuse the plan', 'It makes the query run on the CPU Light pool', 'It removes the need for a connection config', 'It encrypts the result set'], 0, 'Bound parameters are sent separately from the SQL text, so input can never change the statement.'),
    mcq('Which Anypoint MQ acknowledgement mode can lose a message when your flow fails?', ['IMMEDIATE, because it acknowledges the message before your flow runs', 'AUTO, because it acknowledges the message before your flow runs', 'MANUAL, because the broker deletes the message as soon as it delivers it', 'None of them: a failed flow never loses a message'], 0, 'IMMEDIATE acknowledges as the message is consumed, so a later failure loses it. AUTO acknowledges only if the flow finishes without an error, and MANUAL lets you ack or nack yourself; an unacknowledged message returns to the queue and, after the maximum deliveries, moves to the dead-letter queue.'),
    mcq('Which messaging option fits replayable event streams with per-key ordering?', ['Kafka', 'VM queue', 'The async scope', 'The file connector'], 0, 'Kafka keeps a replayable log, partitions by key (for example orderId) and supports dead-letter topics for poison messages.'),
    mcq('How should you think of Object Store v2?', ['A cache-like key-value store with TTLs, not a system of record', 'A relational database for orders', 'A message broker', 'A file system'], 0, 'It suits idempotency keys, watermarks and counters, and eviction is expected.'),
    { type: 'code', q: 'Fill in the element that binds named parameters such as :status.', lang: 'xml', code: '<db:sql>SELECT * FROM orders WHERE status = :status</db:sql>\n<db:___>#[{status: \'PENDING\'}]</db:___>', accept: ['inputparameters'], why: 'db:input-parameters supplies the values for :name placeholders safely.' },
  ],
  8: [
    mcq('A flow\'s on-error-continue runs and sets a payload. What does the HTTP listener return?', ['The success response configured in http:response', 'The error response configured in http:error-response', 'Nothing', 'A 500 from the runtime'], 0, 'on-error-continue completes the flow successfully. on-error-propagate lets the error continue to the caller and uses http:error-response.'),
    mcq('A flow lists on-error-continue type="ANY" first and on-error-propagate type="HTTP:UNAUTHORIZED" second. Which one runs for an HTTP:UNAUTHORIZED error?', ['The ANY handler', 'The HTTP:UNAUTHORIZED handler', 'Both, in order', 'Neither'], 0, 'Handlers are tried in the order they are written and the first match runs, so specific types must be written above ANY.'),
    mcq('How do you make one failing scatter-gather route produce a fallback instead of failing the whole router?', ['Wrap that route in a try scope with on-error-continue', 'Add more routes', 'Use async around the router', 'Increase maxRetries'], 0, 'Without this, one failed route fails everything with MULE:COMPOSITE_ROUTING.'),
    mcq('How can one handler cover two custom errors such as ORDER:NOT_FOUND and ORDER:INVALID_DATA?', ['List both in its type attribute, separated by commas', 'Declare a parent type for them in mule-artifact.json', 'Raise one error inside the other', 'It is impossible, custom errors cannot be handled'], 0, 'Custom types have their own namespace and no parent, so group them in the handler\'s type list or with a when expression.'),
    { type: 'code', q: 'Fill in the element that raises a custom error.', lang: 'xml', code: '<___ type="APP:ORDER_NOT_FOUND"\n  description="#[\'No order found for id \' ++ vars.orderId]"/>', accept: ['raiseerror'], why: 'raise-error creates a typed error, and a description keeps logs useful.' },
  ],
  9: [
    mcq('Which policy requires every consumer to present registered application credentials?', ['Client ID Enforcement', 'IP allow-listing', 'JSON threat protection', 'Rate limiting'], 0, 'Consumers request access in Exchange, get credentials, and the policy validates and meters each call against the client application.'),
    mcq('The apiId in autodiscovery does not match the API Manager instance for that environment. What happens?', ['The app runs but no policies apply and analytics stay empty', 'The app refuses to start', 'Policies apply to every API', 'Traffic is blocked'], 0, 'This is the classic quiet failure: unprotected traffic. Check each environment\'s instance ID after deploying.'),
    mcq('What is the difference between a keystore and a truststore?', ['A keystore holds your identity (private key and certificate), a truststore holds the CAs you trust', 'A keystore holds passwords, a truststore holds logs', 'They are the same file', 'A truststore holds your private key'], 0, 'Truststores also validate client certificates in two-way TLS (mTLS).'),
    mcq('What must match between the command that encrypts a value and the secure-properties:config element that reads it?', ['The key, the algorithm and the mode', 'Only the name of the file', 'Only the key', 'The Mule runtime version'], 0, 'The element decrypts with the key, algorithm and mode that you give it, so they must be the ones used to encrypt.'),
    mcq('How does a flow reference an encrypted property?', ['${secure::db.password}', '${db.password}', '#[secure.db.password]', '$(db.password)'], 0, 'The runtime decrypts secure:: references on load, using a master key that must never be committed.'),
    mcq('Just after a redeploy, an API that is paired through autodiscovery answers 503 for a short time. What is doing that?', ['Gatekeeper blocks the API until its policies have been applied', 'The rate limiting policy has used up its quota', 'The HTTP Listener needs ignoreBasePath set to true', 'The apiId belongs to another environment'], 0, 'Gatekeeper is engaged on a restart or redeploy of a paired API and answers 503 until the policies are applied without errors.'),
    { type: 'code', q: 'Fill in the autodiscovery attribute that points at the API Manager instance.', lang: 'xml', code: '<api-gateway:autodiscovery ___="${api.instance.id}"\n  flowRef="orders-process-api-main"/>', accept: ['apiid'], why: 'apiId comes from a per-environment property so each environment binds to its own API instance.' },
  ],
  10: [
    mcq('Which MUnit element stubs a processor such as http:request so the test needs no real system?', ['munit-tools:mock-when', 'munit:set-event', 'munit-tools:assert-that', 'munit:config'], 0, 'mock-when with then-return replaces the call and returns a payload you control.'),
    mcq('What does a MUnit spy do?', ['Runs your assertions before and/or after the real processor, and cannot change the event', 'Replaces the processor with a fixed answer', 'Records a test for you', 'Hides the call from the flow'], 0, 'A spy leaves the real processor in place and only verifies; mock-when is the element that replaces it.'),
    mcq('Which Maven command runs MUnit tests without deploying the app?', ['mvn clean test', 'mvn clean deploy -DmuleDeploy', 'mvn package -DskipTests', 'anypoint-cli runtime-mgr deploy'], 0, 'MUnit runs in the Maven test phase, and the artifact is not deployed.'),
    mcq('mvn clean deploy succeeds on a project that has a cloudhub2Deployment block, but no application appears in Runtime Manager. Why?', ['Without -DmuleDeploy the plugin only uploads the artifact to the repository', 'CloudHub 2.0 accepts deployments only from the Anypoint CLI', 'The MUnit tests have to be skipped first', 'The plugin deploys only after a manual approval'], 0, 'mvn clean deploy -DmuleDeploy uses the deployment strategy in the POM. Without the flag the artifact only reaches the repository in distributionManagement (Exchange).'),
    mcq('A test builds its input with munit:set-event and needs a correlationId variable. Where should the variable be defined?', ['Inside set-event, under munit:variables', 'In a set-variable placed before set-event', 'In the munit:validation section', 'In the munit:config element'], 0, 'cloneOriginalEvent is false by default, so set-event does not copy the incoming event. Define the variables in set-event itself.'),
    mcq('You try to use the MUnit Test Recorder on a run of a flow in which an HTTP call raises an error that on-error-continue handles. What happens?', ['The recorder cannot create a test for it, so you write the test by hand', 'It records the test and asserts the error type', 'It records the test and mocks the handler', 'It records only the successful processors'], 0, 'The recorder does not create tests for flows with Mule errors raised inside them, even handled ones.'),
    mcq('A value is in config/prod.yaml and the same name is also set as a deployment property. Which value does the application use?', ['The deployment property, because deployment properties are at the top of the order', 'The value in config/prod.yaml, because the file is part of the artifact', 'Whichever was written last', 'Neither, the runtime reports a conflict'], 0, 'The order is deployment, system, environment, then application properties such as your yaml files.'),
    mcq('Which MUnit test attribute asserts that a specific error type is raised?', ['expectedErrorType', 'expectedStatus', 'errorHandler', 'failOn'], 0, 'It matches the type you raise with raise-error, for example APP:ORDER_NOT_FOUND.'),
    mcq('Which stage must a reference CI/CD pipeline put between Sandbox and Production?', ['A manual approval gate', 'Nothing, deploy straight away', 'A rollback', 'A fresh Design Center build'], 0, 'After sandbox deploy and contract tests, a human approves production, which is deployed with the same plugin and a smoke test.'),
    { type: 'code', q: 'Fill in the matcher that asserts equality.', lang: 'xml', code: '<munit-tools:assert-that expression="#[payload.status]"\n  is="#[MunitTools::___(\'CONFIRMED\')]"/>', accept: ['equalto'], why: 'MunitTools::equalTo compares the expression result with the expected value.' },
  ],
  11: [
    mcq('How should a correlation ID survive an asynchronous JMS or Anypoint MQ boundary?', ['Carry it as a message property and rehydrate it in the consumer flow', 'It survives automatically', 'Store it in a flow variable only', 'Drop it and generate a new one'], 0, 'An ID that dies at an async hop makes cross-system tracing impossible.'),
    mcq('What delivery semantics does a watermarked listener give, and what must consumers do?', ['At-least-once, so consumers must be idempotent', 'Exactly-once, so nothing is needed', 'At-most-once, so retry manually', 'No guarantee'], 0, 'After a restart processing resumes from the last persisted watermark, so a record may be seen twice.'),
    mcq('A worker shows GC thrashing on 5 MB payloads at 200 TPS. What is the first lever?', ['Switch from repeatable in-memory streaming to non-repeatable or file-store streaming', 'Add more logging', 'Increase maxRetries', 'Use round-robin'], 0, 'Buffering every large payload in memory drives garbage collection. Streaming lowers heap use sharply.'),
    mcq('Why do two 0.5 vCore replicas beat one 1 vCore worker for availability?', ['Rolling updates keep capacity up while one replica is replaced', 'They use less memory in total', 'They need no health checks', 'They remove the need for a load balancer'], 0, 'CloudHub 2 scales horizontally with replicas, so a deployment never takes the whole app down.'),
    { type: 'code', q: 'Fill in the attribute that makes the store fail if the key already exists, which acts as a lock.', lang: 'xml', code: '<os:store key="#[vars.idempotencyKey]" objectStore="PersistentStore"\n  ___="true">', accept: ['failifpresent'], why: 'failIfPresent makes the put atomic, so a duplicate request is rejected instead of processed twice.' },
  ],
}

export const PYTHON_TESTS: Record<number, TestQ[]> = {
  1: [
    mcq('Why can a beginner often guess what a line of Python does?', ['It uses ordinary words and is written to be read', 'It only allows one line per program', 'It corrects mistakes by itself', 'It is written in pictures'], 0, 'Python favours readable words such as print, much like a recipe.'),
    mcq('In what order does Python run the lines of a simple program?', ['From top to bottom, one at a time', 'Shortest line first', 'All at the same moment', 'From bottom to top'], 0, 'A program is a list of instructions followed in order, so changing the order changes the result.'),
    mcq('What does print("2 + 3") show?', ['2 + 3', '5', '23', 'Nothing'], 0, 'Quotes make it text, so it is shown as written. Without quotes it would be worked out.'),
    mcq('Python says NameError: name \'prnt\' is not defined. What does it mean?', ['It does not know the word prnt', 'A bracket is missing', 'The computer has no printer', 'Text and a number were mixed'], 0, 'A NameError means "I do not know that word". Here print is misspelt.'),
    { type: 'code', q: 'Which instruction shows text on the screen (one word)?', lang: 'python', code: '___("Hello")', accept: ['print'], why: 'print shows whatever is inside its brackets.' },
  ],
  2: [
    mcq('After price = 40 and then price = price + 5, what does price name?', ['45', '40', '405', 'An error'], 0, 'The right side is worked out first, then the name moves to the result.'),
    mcq('What does 10 // 4 give?', ['2', '2.5', '3', '6'], 0, '// keeps the whole part only.'),
    mcq('For name = "Asha", what is name[0]?', ['A', 's', 'a', 'Asha'], 0, 'Positions start at zero.'),
    mcq('What kind of value does input() give back?', ['Text', 'A whole number', 'True or False', 'Whatever was typed decides'], 0, 'It is always text; use int() for a number.'),
    { type: 'code', q: 'Fill the letter that lets the braces be replaced.', lang: 'python', code: 'print(___"Hi {name}")', accept: ['f', 'F'], why: 'An f before the quote makes it an f-string.' },
  ],
  3: [
    mcq("Which branch runs in an if / elif / else chain?", ["The first one whose condition is true", "Every true one", "Always the last", "None"], 0, "Python stops at the first match."),
    mcq("What numbers does range(3) give?", ["0, 1, 2", "1, 2, 3", "0, 1, 2, 3", "3 only"], 0, "It starts at 0 and stops before 3."),
    mcq("What does break do?", ["Leaves the loop", "Skips one item", "Restarts the loop", "Ends the whole program"], 0, "continue skips; break leaves."),
    mcq("Why might a while loop never end?", ["Its condition never becomes false", "It has too many lines", "It uses print", "It has no range"], 0, "Something inside must change."),
    mcq("In match, what does case _ catch?", ["Anything not matched above", "Only an underscore", "Errors", "Empty text"], 0, "It is the catch-all."),
  ],
  4: [
    mcq("Which collection finds a value by name?", ["dict", "list", "set", "tuple"], 0, "A dictionary maps keys to values."),
    mcq("What does orders[1:3] include?", ["Positions 1 and 2", "Positions 1, 2 and 3", "Positions 0 to 3", "Position 3 only"], 0, "The stop position is left out."),
    mcq("What does a set do with repeats?", ["Keeps one of each", "Counts them", "Raises an error", "Keeps all"], 0, "Sets hold unique values."),
    mcq("Which cannot be changed after it is made?", ["tuple", "list", "dict", "set"], 0, "A tuple is fixed."),
    mcq("What does list.append give back?", ["None", "The new list", "The item", "The length"], 0, "It changes the list in place."),
  ],
  5: [
    mcq("What does a function give back with no return?", ["None", "0", "An error", "Its name"], 0, "It returns None."),
    mcq("Where can a name made inside a function be seen?", ["Only inside it", "Everywhere", "Only outside", "In other files"], 0, "That is its scope."),
    mcq("In def greet(name, word=\"Hi\"), what is \"Hi\"?", ["A default value", "A required value", "A comment", "A module"], 0, "Used when no word is passed."),
    mcq("What is pip for?", ["Installing packages", "Running files", "Sorting lists", "Deleting modules"], 0, "pip installs packages."),
    mcq("What does key= in sorted() tell Python?", ["What to compare", "Which item to delete", "The list name", "How many to keep"], 0, "The key function picks the value."),
  ],
  6: [
    mcq("What does mode \"a\" do?", ["Adds to the end", "Erases then writes", "Only reads", "Deletes the file"], 0, "\"w\" erases, \"a\" appends."),
    mcq("What does a with block do for a file?", ["Closes it when the block ends", "Copies it", "Encrypts it", "Deletes it"], 0, "Even after an error."),
    mcq("What type are values read from CSV?", ["Text", "int", "float", "bool"], 0, "Convert them yourself."),
    mcq("Why name the error in except?", ["So other bugs are not hidden", "It runs faster", "Python cannot run without it", "To print colour"], 0, "A bare except swallows everything."),
    mcq("What is a path?", ["The address of a file or folder", "A loop", "A kind of error", "A list"], 0, "It says where something is."),
  ],
  7: [
    mcq("What is an object?", ["One thing made from a class", "A kind of loop", "A file", "A module"], 0, "The class is the plan; the object is one built from it."),
    mcq("What is self in a method?", ["The object it was called on", "The class name", "A global", "The return value"], 0, "Python passes it in."),
    mcq("\"A car has an engine\" is which idea?", ["Composition", "Inheritance", "Recursion", "Scope"], 0, "One object inside another."),
    mcq("What does a dataclass write for you?", ["The set-up, printing and comparing", "The tests", "A database", "Type checks at run time"], 0, "It removes repetitive code."),
    mcq("Are type hints enforced by Python when running?", ["No", "Yes", "Only for int", "Only in classes"], 0, "Checkers and editors use them."),
  ],
  8: [
    mcq("What does Path.suffix give?", ["The file ending", "The folder", "The file size", "The date"], 0, "For bill.pdf it is .pdf."),
    mcq("What is timedelta?", ["A length of time", "A time zone", "A file", "A pattern"], 0, "Add it to a date to move forward."),
    mcq("In a regex, what does \\d match?", ["A digit", "A dot", "A space", "Any word"], 0, "d stands for digit."),
    mcq("What should you check before reading a web reply?", ["The status code", "The file name", "The font", "The line count"], 0, "200 means it worked."),
    mcq("What does argparse do?", ["Reads command-line options", "Parses dates", "Sorts files", "Sends email"], 0, "It turns typed options into values."),
  ],
  9: [
    mcq("Where does SQLite keep a database?", ["In a single file", "On a remote server only", "In the cloud", "In a spreadsheet"], 0, "It needs no server."),
    mcq("How do you pass a typed value into SQL safely?", ["With ? placeholders", "With an f-string", "By adding strings", "With format()"], 0, "Values travel apart from the command."),
    mcq("What does pandas groupby do?", ["Splits rows into groups", "Deletes rows", "Draws a chart", "Sorts files"], 0, "Then you total each group."),
    mcq("Why keep the raw data when cleaning?", ["So mistakes can be undone", "It runs faster", "Python requires it", "To make charts"], 0, "Cleaning can remove too much."),
    mcq("What does \"#\" * 3 give?", ["###", "#3", "3#", "An error"], 0, "Text is repeated."),
  ],
  10: [
    mcq("What does status 404 mean?", ["Not found", "Success", "Server crashed", "Redirect"], 0, "The address has nothing there."),
    mcq("What is a route?", ["An address joined to a function", "A database table", "A test", "A secret"], 0, "It decides which code runs."),
    mcq("Where should an API key live?", ["In the environment, outside the code", "In the source file", "In the README", "In the page"], 0, "Code gets shared."),
    mcq("What does assert do when the condition is false?", ["Raises an error", "Prints true", "Skips the file", "Retries"], 0, "That is how tests fail."),
    mcq("Where must input be validated?", ["On the server", "Only in the browser", "Nowhere", "In the database name"], 0, "Clients can send anything."),
  ],
  11: [
    mcq("What does Python turn source into before running it?", ["Bytecode", "A text file", "A database", "HTML"], 0, "The interpreter runs bytecode."),
    mcq("What does a generator do?", ["Gives values one at a time", "Creates all values first", "Sorts values", "Deletes values"], 0, "It pauses at each yield."),
    mcq("In the usual build, what does the GIL limit?", ["Running Python code in several threads at once", "The number of files", "Memory size", "Network speed"], 0, "One thread runs Python code at a time."),
    mcq("Which suits many waiting network calls?", ["async", "A single loop that sleeps", "Sorting", "A decorator"], 0, "Waits can overlap."),
    mcq("What should you do before optimising?", ["Measure", "Rewrite everything", "Add threads", "Delete tests"], 0, "Find the slow part first."),
  ],
}

/** A fresh copy of a test with each multiple-choice question's options in a random order (the right answer is re-pointed), so no position is ever the answer by habit. */
export const shuffleOptions = (qs: TestQ[]): TestQ[] =>
  qs.map((q) => {
    if (q.type !== 'mcq') return q
    const order = q.opts.map((_, i) => i)
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
    return { ...q, opts: order.map((i) => q.opts[i]), answer: order.indexOf(q.answer) }
  })

export const GHA_TESTS: Record<number, TestQ[]> = {
  1: [
    mcq('You run git add, edit the same file again, then git commit. What is saved?', ['The version you staged with git add', 'The newest version of the file', 'Both versions as two commits', 'Nothing, Git refuses'], 0, 'A commit takes what is in the staging area. Later edits stay in your working files.'),
    mcq('What is a branch?', ['A movable name that points at a commit', 'A second copy of every file', 'A folder on the server', 'A list of uncommitted edits'], 0, 'Creating a branch only adds a name, so it is instant.'),
    mcq('You commit on timeline/apollo and switch to main. Where is the new work?', ['On timeline/apollo only', 'On both branches', 'Deleted', 'Only on the server'], 0, 'main does not move until the work is merged into it.'),
    mcq('You committed but did not push. Who can see the commit on GitHub?', ['Nobody yet', 'Everyone with access', 'Only repository admins', 'Only you, on GitHub'], 0, 'A commit stays on your computer until you push it.'),
    { type: 'code', q: 'Create a new branch and move to it in one command (fill the flag).', lang: 'bash', code: 'git switch ___ timeline/apollo', accept: ['-c', '--create'], why: '-c creates the branch, then switches to it.' },
  ],
  2: [
    mcq('main has not moved since you branched. What does a plain git merge of your branch do?', ['Fast-forwards main without a new commit', 'Creates a merge commit with two parents', 'Copies the commits with new ids', 'Stops and reports a conflict'], 0, 'With nothing new on main, Git only slides the name forward.'),
    mcq('When does a merge conflict happen?', ['Both sides changed the same lines differently', 'Both sides added any commit at all', 'The branch was never pushed anywhere', 'The two branches have different names'], 0, 'Git can combine changes to separate places by itself.'),
    mcq('What does git rebase main do to your branch commits?', ['Replays them on main as new commits', 'Moves them unchanged, keeping their ids', 'Joins them to main with a merge commit', 'Deletes them and keeps the files only'], 0, 'The replayed commits have a new parent, so they get new ids.'),
    mcq('You fixed a conflicted file during a merge. What comes next?', ['git add the file, then git commit', 'git push, then git merge once more', 'git reset --hard, then git commit', 'git switch to the other branch'], 0, 'git add marks the conflict as resolved.'),
    { type: 'code', q: 'Give up a conflicted merge (fill the flag).', lang: 'bash', code: 'git merge ___', accept: ['--abort'], why: '--abort returns you to the state before the merge.' },
  ],
  3: [
    mcq('A bad commit is already on the shared main branch. What is the safe fix?', ['git revert, which adds a cancelling commit', 'git reset --hard, then a forced push', 'Delete main and create it once more', 'git restore on every changed file'], 0, 'Revert keeps history, so nobody else is broken.'),
    mcq('What does git reset --soft HEAD~1 keep?', ['The last commit changes, still staged', 'The last commit, still on the branch', 'Nothing from the last commit at all', 'Only the message of the last commit'], 0, 'The branch moves back and the changes stay in the staging area.'),
    mcq('You deleted a branch by mistake. Where can you find its last commit id?', ['In git reflog on your computer', 'In git status on your computer', 'In git diff on your computer', 'Nowhere, the commit is destroyed'], 0, 'The reflog records where HEAD has been.'),
    mcq('How does a tag differ from a branch?', ['It stays put when you make new commits', 'It moves forward with each new commit', 'It holds a second copy of the files', 'It can exist only on the server side'], 0, 'A tag marks one moment.'),
    { type: 'code', q: 'Undo the latest commit by adding a new one (fill the command).', lang: 'bash', code: 'git ___ HEAD', accept: ['revert'], why: 'revert creates the opposite change as a new commit.' },
  ],
  4: [
    mcq('How do you answer requested changes on an open pull request?', ['Commit on the same branch and push it', 'Close it and open a brand new one', 'Commit straight to main and push it', 'Delete the branch and start it again'], 0, 'The pull request follows its branch.'),
    mcq('A reviewer requested changes and main has no protection rules. Can it be merged?', ['Yes, nothing blocks the merge button', 'No, GitHub always blocks that merge', 'No, not until the reviewer is removed', 'Yes, but only by deleting the review'], 0, 'Only a protection rule makes reviews required.'),
    mcq('Which merge method turns a whole branch into one commit?', ['Squash and merge', 'Merge commit', 'Rebase and merge', 'Fast-forward only'], 0, 'Squash combines the changes into a single commit.'),
    mcq('You merged on GitHub. Why does your local main not show it?', ['You have not pulled from origin yet', 'The merge failed without saying so', 'GitHub removed main from your disk', 'Local branches can never be updated'], 0, 'The merge happened on the server copy.'),
    { type: 'code', q: 'Open a pull request with the GitHub CLI (fill the command).', lang: 'bash', code: 'gh pr ___', accept: ['create'], why: 'gh pr create opens a pull request for the current branch.' },
  ],
  5: [
    mcq('Where must workflow files be saved?', ['In .github/workflows/', 'In .github/actions.txt', 'In the root of the repo', 'In a branch named ci'], 0, 'GitHub reads YAML files from that folder.'),
    mcq('A job fails on npm test because package.json is missing from the machine. What is the likely cause?', ['No checkout step ran before it', 'The job name was too long', 'The push went to origin', 'YAML used spaces, not tabs'], 0, 'A job starts without your code.'),
    mcq('How do two jobs run by default, with no needs key?', ['Side by side', 'One after other', 'Only the first one', 'Only on a tag'], 0, 'needs is what makes one wait.'),
    mcq('Job B needs job A, and A fails. What happens to B by default?', ['It is skipped', 'It runs anyway', 'It runs twice', 'It restarts A'], 0, 'A needed job must succeed.'),
    { type: 'code', q: 'Fill the key that lists the events.', lang: 'yaml', code: '___:\n  push:\n    branches: [main]', accept: ['on'], why: 'on names the events that start a workflow.' },
  ],
  6: [
    mcq('Under pull_request, what does branches: [main] filter on?', ['The branch the request goes into', 'The branch the request comes from', 'Any branch with main in its name', 'The branch you have checked out'], 0, 'It matches the base branch.'),
    mcq('A push changes only docs/a.md. The filter is paths-ignore: [docs/**]. Does it run?', ['No, every changed file is ignored', 'Yes, ignore filters only warn you', 'Yes, but it skips the first job', 'No, markdown never starts a run'], 0, 'It is skipped only when all changed files match.'),
    mcq('The only filter is branches: [main]. You push tag v1. What happens?', ['The workflow does not run', 'The workflow runs one time', 'The workflow runs on main', 'The tag push is rejected'], 0, 'No tags filter means tag pushes are not selected.'),
    mcq('Where must a workflow file be so it can be started by hand?', ['On the default branch', 'On any pushed branch', 'Only on a release tag', 'On your computer only'], 0, 'workflow_dispatch needs the file on the default branch.'),
    { type: 'code', q: 'Fill the event that allows a manual start.', lang: 'yaml', code: 'on:\n  ___:', accept: ['workflow_dispatch'], why: 'workflow_dispatch adds the Run workflow button.' },
  ],
  7: [
    mcq('A matrix has os with 2 values and node with 3. How many jobs run?', ['6 jobs', '5 jobs', '3 jobs', '2 jobs'], 0, 'Every value of one list is paired with every value of the other.'),
    mcq('What does fail-fast do by default when one matrix job fails?', ['Cancels the remaining matrix jobs', 'Retries the job that just failed', 'Marks the whole run as passing', 'Waits for someone to approve it'], 0, 'fail-fast is on unless you set it to false.'),
    mcq('Which condition lets a report job run whether tests pass or fail?', ['always()', 'success()', 'failure()', 'matrix()'], 0, 'always() is true in both cases.'),
    mcq('How does a job get a value made by an earlier job?', ['Through needs and job outputs', 'Through a shared shell variable', 'Through the same local folder', 'Through the commit message'], 0, 'Jobs do not share a machine.'),
    { type: 'code', q: 'Fill the key that makes this job wait for test.', lang: 'yaml', code: 'report:\n  ___: test', accept: ['needs'], why: 'needs sets the order between jobs.' },
  ],
  8: [
    mcq('Why can a deploy job not see files made by the build job?', ['Each job gets its own fresh machine', 'Files are deleted after each step', 'Deploy jobs cannot read any files', 'The files must be committed first'], 0, 'Use artifacts to move results between jobs.'),
    mcq('Which is the best use of a cache?', ['Downloaded packages you can fetch again', 'The release build you must hand over', 'The logs of a run you want to keep', 'A password needed by the deploy step'], 0, 'A cache may be missing, so keep only what can be rebuilt.'),
    mcq('When is a new cache saved?', ['After the job succeeds', 'Before the first step', 'Only when a job fails', 'Only for tagged commits'], 0, 'A failed job does not save its cache.'),
    mcq('Can branch b use a cache made on its sibling branch a?', ['No, only its own, base or default', 'Yes, any branch can use any cache', 'Yes, if both have the same author', 'No, caches never leave one run'], 0, 'Cache access is limited by branch.'),
    { type: 'code', q: 'Fill the key that names the upload-artifact inputs block.', lang: 'yaml', code: '- uses: actions/upload-artifact@v7\n  ___:\n    name: site\n    path: dist', accept: ['with'], why: 'with passes inputs to an action.' },
  ],
  9: [
    mcq('A key was committed and pushed. What do you do first?', ['Revoke or replace the key', 'Delete the line and commit', 'Rewrite the branch history', 'Make the repository private'], 0, 'Assume a published key has been copied.'),
    mcq('A workflow lists only permissions: issues: write. What can the token do with contents?', ['Nothing, it is set to none', 'Read and write all of them', 'Read them, as before that', 'Write them, but not read'], 0, 'Unlisted permissions become none.'),
    mcq('Why pass a pull request title through env instead of writing it into run?', ['So it cannot run as a command', 'So the step finishes faster', 'So the title is kept secret', 'So the log shows more detail'], 0, 'Text pasted into a script can be executed.'),
    mcq('Which reference to an action cannot be moved to other code?', ['A full commit SHA', 'A major tag like v7', 'A branch like main', 'A release title'], 0, 'Tags and branches can be moved.'),
    { type: 'code', q: 'Fill the context that reads a stored secret.', lang: 'yaml', code: 'env:\n  API_KEY: ${{ ___.API_KEY }}', accept: ['secrets'], why: 'Secrets are read through the secrets context.' },
  ],
  10: [
    mcq('A required workflow is skipped by a path filter. What does the pull request show?', ['The check stays Pending', 'The check shows as passed', 'The check disappears', 'The check fails at once'], 0, 'Nothing reports, so the merge stays blocked.'),
    mcq('A required job is skipped by its if: condition. How does it count?', ['As a passing check', 'As a failing check', 'As a Pending check', 'As a missing check'], 0, 'A conditionally skipped job reports success.'),
    mcq('What stops a failing pull request from being merged?', ['A rule that requires the check', 'The workflow file on its own', 'The red mark on the commit', 'A push filter on main'], 0, 'Without a rule, a failed run only informs.'),
    mcq('Which name do you require as a status check for an Actions job?', ['The name of the job', 'The name of the file', 'The name of the step', 'The name of the branch'], 0, 'Checks are reported per job.'),
    { type: 'code', q: 'Fill the filter that limits this to pull requests into main.', lang: 'yaml', code: 'on:\n  pull_request:\n    ___: [main]', accept: ['branches'], why: 'branches filters the base branch.' },
  ],
  11: [
    mcq('Which event makes a workflow callable by another one?', ['workflow_call', 'workflow_run', 'push', 'release'], 0, 'workflow_call marks it as reusable.'),
    mcq('What does a composite action share?', ['A group of steps', 'A set of runners', 'Whole workflows', 'Branch rules'], 0, 'It is used as one step inside a job.'),
    mcq('What must every run step in a composite action state?', ['Its shell', 'Its runner', 'Its branch', 'Its event'], 0, 'shell is required there.'),
    mcq('How can a called workflow receive all the caller secrets?', ['secrets: inherit', 'permissions: all', 'with: secrets', 'env: inherit'], 0, 'Secrets are not passed on by default.'),
    { type: 'code', q: 'Fill the key that calls a reusable workflow.', lang: 'yaml', code: 'check:\n  ___: ./.github/workflows/checks.yml', accept: ['uses'], why: 'uses at job level calls a workflow.' },
  ],
  12: [
    mcq('A job names an environment that requires a reviewer. What happens?', ['It waits until someone approves', 'It runs, then asks for a review', 'It fails at once with an error', 'It is skipped and counts as done'], 0, 'The job does not start before approval.'),
    mcq('What is the safe way to roll back a bad commit on main?', ['Revert it and deploy again', 'Delete the branch and retry', 'Force push an older commit', 'Remove the release notes'], 0, 'Revert keeps history intact.'),
    mcq('Which setting keeps two deployments from running together?', ['concurrency', 'matrix', 'permissions', 'paths'], 0, 'Runs in one group do not run at the same time.'),
    mcq('What does reverting the code not repair by itself?', ['Data already changed in a database', 'The files held in the repository', 'The history of the main branch', 'The next build from main'], 0, 'Stored data needs its own fix.'),
    { type: 'code', q: 'Fill the key that ties a job to a deployment place.', lang: 'yaml', code: 'deploy:\n  runs-on: ubuntu-latest\n  ___: production', accept: ['environment'], why: 'environment applies that place’s rules and secrets.' },
  ],
  13: [
    mcq('A pull request has a merge conflict. What happens to its pull_request checks?', ['They do not run until it is solved', 'They run on the branch without main', 'They run twice, once for each side', 'They pass, as nothing was tested'], 0, 'There is no merge result to test.'),
    mcq('main is protected and needs a rollback. What is the usual route?', ['Revert on a branch, then open a pull request', 'Reset main and force push it straight back', 'Delete the release and leave main as it is', 'Turn the rule off and edit main on the site'], 0, 'A rollback goes through the same gate.'),
    mcq('A merge commit must be reverted. What do you add to git revert?', ['-m 1 to keep the main side', '--hard to drop the history', '--squash to join commits', '-d to delete the branch'], 0, '-m names the parent to keep.'),
    mcq('Which tag filter starts a workflow for v1.0?', ["tags: ['v*']", "branches: ['v*']", "paths: ['v*']", "types: ['v*']"], 0, 'Tag pushes are selected with tags.'),
    { type: 'code', q: 'Push the tag v1.0 to origin (fill the word).', lang: 'bash', code: 'git ___ origin v1.0', accept: ['push'], why: 'A tag must be pushed to reach GitHub.' },
  ],
}

export const testsFor = (course: CourseId): Record<number, TestQ[]> => (course === 'rust' ? RUST_TESTS : course === 'postgres' ? POSTGRES_TESTS : course === 'mulesoft' ? MULESOFT_TESTS : course === 'python' ? PYTHON_TESTS : course === 'gha' ? GHA_TESTS : JAVA_TESTS)

/** The test of a module. Tests are written per module key (the stable number a module keeps when modules are reordered), not per position. */
export const testOf = (course: CourseId, phase: { id: number; key?: number }): TestQ[] | undefined => testsFor(course)[phase.key ?? phase.id]
