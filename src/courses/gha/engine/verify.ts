// Headless checks for the Timeline Keeper engine. Run with: npm run verify:gha
import { merge3 } from './diff3'
import { run, type Result } from './git'
import { build, TASKS } from './tasks'
import { canWrite, expand, matches, trigger } from './actions'
import { emptyRepo, headFiles, headId, type Repo } from './repo'

let passed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail = '') {
  if (ok) passed++
  else failures.push(`${name}${detail ? `\n      ${detail.replace(/\n/g, '\n      ')}` : ''}`)
}

/** A tiny shell session over a repo. */
function session(repo: Repo = emptyRepo()) {
  const s = {
    repo,
    last: null as unknown as Result,
    do(...lines: string[]) {
      for (const l of lines) { s.last = run(s.repo, l); s.repo = s.last.repo }
      return s.last
    },
    must(...lines: string[]) {
      for (const l of lines) { s.do(l); if (s.last.code !== 0) throw new Error(`"${l}" failed: ${s.last.out}`) }
      return s
    },
  }
  return s
}
const base = () => session().must('echo one > a.txt', 'echo keep > b.txt', 'git add .', 'git commit -m "start"', 'git push -u origin main')
const fork = (ours: string, theirs: string) =>
  base().must('git switch -c alt', `echo ${theirs} > a.txt`, 'git commit -am "theirs"', 'git switch main', `echo ${ours} > a.txt`, 'git commit -am "ours"')

// commits and staging
{
  const s = session()
  check('commit needs staged changes', s.do('git commit -m x').code === 1)
  s.must('echo hi > f', 'git add f', 'echo more >> f', 'git commit -m "first"')
  check('commit takes the staged version, not the working file', headFiles(s.repo).f === 'hi\n' && s.repo.work.f === 'hi\nmore\n')
  check('status shows the unstaged change', s.do('git status').out.includes('modified:   f'))
  check('a failed command changes nothing', (() => { const before = JSON.stringify(s.repo); s.do('git switch nope'); return JSON.stringify(s.repo) === before })())
  check('&& stops after a failure', s.do('git switch nope && echo z > z').code === 1 && !('z' in s.repo.work))
}

// branches
{
  const s = base().must('git switch -c alt', 'echo x > c.txt', 'git add .', 'git commit -m "alt work"', 'git switch main')
  check('switching removes the other branch’s files', !('c.txt' in s.repo.work))
  check('-d refuses an unmerged branch', s.do('git branch -d alt').out.includes('not fully merged'))
  const tip = s.repo.branches.alt
  s.must('git branch -D alt')
  check('-D removes the branch but keeps the commit', !s.repo.branches.alt && !!s.repo.commits[tip])
  s.must(`git branch back ${tip.slice(0, 7)}`)
  check('a deleted branch can be recovered by id', s.repo.branches.back === tip)
  const d = base().must('git switch -c alt', 'echo two > a.txt', 'git commit -am two', 'git switch main', 'echo dirty > a.txt')
  check('switch refuses to overwrite local changes', d.do('git switch alt').out.includes('would be overwritten'))
}

// merge
{
  const ff = base().must('git switch -c alt', 'echo two > a.txt', 'git commit -am two', 'git switch main')
  check('fast-forward moves main without a new commit', ff.do('git merge alt').out.includes('Fast-forward') && headId(ff.repo) === ff.repo.branches.alt)
  const nf = base().must('git switch -c alt', 'echo two > a.txt', 'git commit -am two', 'git switch main', 'git merge --no-ff alt')
  check('--no-ff makes a merge commit', nf.repo.commits[headId(nf.repo)!].parents.length === 2)

  const s = fork('mine', 'yours')
  const r = s.do('git merge alt')
  check('conflicting merge stops with markers', r.code === 1 && s.repo.work['a.txt'] === '<<<<<<< HEAD\nmine\n=======\nyours\n>>>>>>> alt\n', s.repo.work['a.txt'])
  check('cannot commit with unmerged files', s.do('git commit -m no').code === 1)
  s.must('echo both > a.txt', 'git add a.txt', 'git commit --no-edit')
  check('resolved merge has two parents', s.repo.commits[headId(s.repo)!].parents.length === 2 && headFiles(s.repo)['a.txt'] === 'both\n' && !s.repo.pending)

  const a = fork('mine', 'yours')
  a.do('git merge alt')
  a.must('git merge --abort')
  check('merge --abort restores the files', a.repo.work['a.txt'] === 'mine\n' && !a.repo.pending)

  const t = fork('mine', 'yours')
  t.do('git merge alt')
  t.must('git checkout --theirs a.txt', 'git add a.txt', 'git merge --continue')
  check('checkout --theirs picks the incoming side', headFiles(t.repo)['a.txt'] === 'yours\n')

  const q = base().must('git switch -c alt', 'echo two > a.txt', 'git commit -am two', 'git switch main', 'git merge --squash alt', 'git commit -m squashed')
  check('squash makes one commit with one parent', q.repo.commits[headId(q.repo)!].parents.length === 1 && headFiles(q.repo)['a.txt'] === 'two\n')

  check('separate line edits merge cleanly', !merge3('1\n2\n3\n4\n5\n', 'A\n2\n3\n4\n5\n', '1\n2\n3\n4\nB\n', 'x', 'y').conflict)
}

// rebase
{
  const s = base().must('git switch -c alt', 'echo x > c.txt', 'git add .', 'git commit -m "alt work"', 'git switch main', 'echo two > a.txt', 'git commit -am two', 'git switch alt')
  const old = headId(s.repo)!
  s.must('git rebase main')
  const now = s.repo.commits[headId(s.repo)!]
  check('rebase writes a new commit on top of main', now.id !== old && now.parents[0] === s.repo.branches.main && !!s.repo.commits[old])
  check('rebased branch has both changes', headFiles(s.repo)['a.txt'] === 'two\n' && headFiles(s.repo)['c.txt'] === 'x\n' && s.repo.head.branch === 'alt')

  const k = fork('mine', 'yours').must('git switch alt')
  check('rebase can conflict', k.do('git rebase main').code === 1 && k.repo.pending?.conflicts[0] === 'a.txt')
  k.must('echo both > a.txt', 'git add a.txt', 'git rebase --continue')
  check('rebase --continue finishes on the branch', k.repo.head.branch === 'alt' && headFiles(k.repo)['a.txt'] === 'both\n' && !k.repo.pending)

  const b = fork('mine', 'yours').must('git switch alt')
  const tip = headId(b.repo)
  b.do('git rebase main')
  b.must('git rebase --abort')
  check('rebase --abort returns to where it began', b.repo.head.branch === 'alt' && headId(b.repo) === tip && b.repo.work['a.txt'] === 'yours\n')
}

// undo
{
  const s = base().must('echo wrong > a.txt', 'git commit -am "bad date"')
  const bad = headId(s.repo)!
  s.must('git revert HEAD')
  check('revert adds a commit and keeps history', headFiles(s.repo)['a.txt'] === 'one\n' && s.repo.commits[headId(s.repo)!].parents[0] === bad)

  const m = base().must('git switch -c alt', 'echo x > c.txt', 'git add .', 'git commit -m w', 'git switch main', 'git merge --no-ff alt')
  check('reverting a merge needs -m', m.do('git revert HEAD').out.includes('no -m option'))
  m.must('git revert -m 1 HEAD')
  check('revert -m 1 removes what the branch brought', !('c.txt' in headFiles(m.repo)))

  const r = base().must('echo two > a.txt', 'git commit -am two')
  const soft = session(structuredClone(r.repo)).must('git reset --soft HEAD~1')
  check('reset --soft keeps the change staged', soft.repo.index['a.txt'] === 'two\n' && headFiles(soft.repo)['a.txt'] === 'one\n')
  const mixed = session(structuredClone(r.repo)).must('git reset HEAD~1')
  check('reset (mixed) keeps the change unstaged', mixed.repo.index['a.txt'] === 'one\n' && mixed.repo.work['a.txt'] === 'two\n')
  const hard = session(structuredClone(r.repo)).must('git reset --hard HEAD~1')
  check('reset --hard drops the change', hard.repo.work['a.txt'] === 'one\n')
  check('reflog still points at the dropped commit', hard.do('git reflog').out.includes(headId(r.repo)!.slice(0, 7)))

  const cp = base().must('git switch -c alt', 'echo x > c.txt', 'git add .', 'git commit -m pickme', 'git switch main', 'git cherry-pick alt')
  check('cherry-pick copies one commit', headFiles(cp.repo)['c.txt'] === 'x\n' && headId(cp.repo) !== cp.repo.branches.alt)
}

// remote, tags and push events
{
  const s = base().must('git switch -c alt')
  check('push without upstream explains the fix', s.do('git push').out.includes('--set-upstream'))
  const p = s.do('git push -u origin alt')
  check('pushing a new branch raises a push event', p.events.length === 1 && p.events[0].ref === 'refs/heads/alt' && p.events[0].before === null)
  s.must('git tag v1.0')
  check('pushing a tag raises a tag event', s.do('git push origin v1.0').events[0]?.ref === 'refs/tags/v1.0')
  check('pushing nothing raises no event', s.do('git push').events.length === 0)

  s.must('echo two > a.txt', 'git commit -am two', 'git push', 'git reset --hard HEAD~1', 'echo other > a.txt', 'git commit -am other')
  check('a rewritten branch is rejected', s.do('git push').out.includes('[rejected]'))
  check('--force-with-lease replaces what you have seen', s.do('git push --force-with-lease').events[0]?.forced === true)

  // a teammate pushes while you work
  const w = base()
  const mate = session(structuredClone(w.repo)).must('echo mate > b.txt', 'git commit -am mate', 'git push')
  w.repo.commits = { ...w.repo.commits, ...mate.repo.commits }
  w.repo.origin = mate.repo.origin
  w.repo.clock = mate.repo.clock
  w.must('echo two > a.txt', 'git commit -am mine')
  check('push is rejected when origin moved', w.do('git push').out.includes('fetch first'))
  check('--force-with-lease protects unseen work', w.do('git push --force-with-lease').out.includes('stale info'))
  check('pull asks how to reconcile', w.do('git pull').out.includes('divergent'))
  w.must('git pull --rebase', 'git push')
  check('after pull --rebase both changes are there', headFiles(w.repo)['b.txt'] === 'mate\n' && headFiles(w.repo)['a.txt'] === 'two\n')
  w.must('git switch -c gone', 'git push -u origin gone', 'git switch main', 'git push origin --delete gone')
  check('remote branch can be deleted', !w.repo.origin.branches.gone && !!w.repo.branches.gone)
}

check('task ids are unique', new Set(TASKS.map((t) => t.id)).size === TASKS.length)
for (const t of TASKS.filter((t) => t.solution.length)) {
  check(`${t.id}: not solved at the start`, !t.done(build(t.setup)))
  check(`${t.id}: solution solves it`, t.done(build([...t.setup, ...t.solution])))
}

{
  const s = base().must('git switch -c alt', 'echo two > a.txt', 'git commit -am two')
  check('a PR needs a pushed branch', s.do('gh pr create').out.includes('push the branch first'))
  s.must('git push -u origin alt', 'gh pr create')
  const was = s.repo.branches.alt
  s.must('echo "on:\n  push:\n    branches: [main]\njobs:\n  a:\n    runs-on: x\n    steps:\n      - run: echo hi" > .github/workflows/p.yml', 'git add .', 'git commit -m w', 'git push')
  s.must('gh pr merge 1 --rebase')
  check('merging a pull request triggers push on main', !!s.repo.runs?.some((x) => x.event === 'push' && x.branch === 'main'))
  check('rebase and merge makes new commit ids', s.repo.origin.branches.main !== was)
  check('merging on origin leaves local main behind', s.repo.branches.main !== s.repo.origin.branches.main)
}

{
  const yaml = (globalThis as unknown as { lessonYaml: string[] }).lessonYaml
  check('lessons contain workflow YAML', yaml.length > 0)
  const reusable = yaml.find((t) => t.includes('workflow_call:')) ?? ''
  for (const [i, text] of yaml.entries()) {
    if (text === reusable) continue          // checked through the workflow that calls it
    const s = session()
    const tagged = text.includes('tags:')
    trigger(s.repo, /^  push\b|on: push/m.test(text) ? 'push' : 'pull_request', tagged ? 'v1' : 'main', 'main', 'abcdef0', { '.github/workflows/l.yml': text, 'package.json': '{}', 'deploy.sh': 'x', 'release.sh': 'x', '.github/workflows/checks.yml': reusable }, [], tagged)
    const x = s.repo.runs?.[0]
    check(`lesson YAML ${i + 1} runs green`, x?.status === 'success', x?.error)
  }
  check('! pattern excludes a branch', !matches({ push: { branches: ['release/**', '!release/old'] } }, 'push', 'release/old'))
  check('* does not cross a slash', !matches({ push: { branches: ['feature/*'] } }, 'push', 'feature/a/b'))
  const s = session()
  trigger(s.repo, 'push', 'main', 'main', 'abcdef0', { '.github/workflows/l.yml': 'on: push\njobs:\n  a:\n    runs-on: x\n    steps:\n      - run: npm test\n  b:\n    needs: a\n    runs-on: x\n    steps:\n      - run: echo hi\n' })
  check('a failed job skips the job that needs it', s.repo.runs?.[0].jobs.map((j) => j.status).join() === 'failure,skipped')
}

{
  const on = (f: object) => ({ push: f })
  check('paths needs one matching file', !matches(on({ paths: ['src/**'] }), 'push', 'main', ['docs/a.md']) && matches(on({ paths: ['src/**'] }), 'push', 'main', ['docs/a.md', 'src/x']))
  check('paths-ignore skips only if every file is ignored', !matches(on({ 'paths-ignore': ['docs/**'] }), 'push', 'main', ['docs/a.md']) && matches(on({ 'paths-ignore': ['docs/**'] }), 'push', 'main', ['docs/a.md', 'b']))
  check('**/ also matches the root', matches(on({ paths: ['**/README.md'] }), 'push', 'main', ['README.md']))
  check('a branches filter ignores tag pushes', !matches(on({ branches: ['main'] }), 'push', 'v1', [], true))
  check('a tags filter ignores branch pushes', !matches(on({ tags: ['v*'] }), 'push', 'main', ['a']) && matches(on({ tags: ['v*'] }), 'push', 'v1', [], true))
  const s = base().must('echo "on: workflow_dispatch\njobs:\n  a:\n    runs-on: x\n    steps:\n      - run: echo hi" > .github/workflows/m.yml', 'git add .', 'git commit -m m', 'git push')
  check('push does not start a manual workflow', !s.repo.runs?.length)
  s.must('gh workflow run m.yml')
  check('gh workflow run starts it', s.repo.runs?.[0].event === 'workflow_dispatch' && s.repo.runs[0].status === 'success')
}

{
  check('matrix combines lists', expand({ a: [1, 2], b: [3, 4] }).length === 4)
  check('exclude then include', JSON.stringify(expand({ a: [1, 2], exclude: [{ a: 1 }], include: [{ a: 2, x: 'y' }, { a: 9 }] })) === '[{"a":2,"x":"y"},{"a":9}]')
  const job = (s: string) => { const t = session(); trigger(t.repo, 'push', 'main', 'main', 'abcdef0', { '.github/workflows/l.yml': s }); return t.repo.runs![0] }
  const m = 'on: push\njobs:\n  t:\n    runs-on: x\n    strategy:\n      matrix:\n        v: [1, 2]\n    steps:\n      - run: false\n'
  check('fail-fast cancels the other legs', job(m).jobs.map((j) => j.status).join() === 'failure,cancelled')
  const o = job("on: push\njobs:\n  a:\n    runs-on: x\n    outputs:\n      y: ${{ steps.s.outputs.y }}\n    steps:\n      - id: s\n        run: echo \"y=1969\" >> $GITHUB_OUTPUT\n  b:\n    needs: a\n    runs-on: x\n    steps:\n      - run: echo ${{ needs.a.outputs.y }}\n")
  check('a job output reaches the next job', !!o.jobs[1]?.log.includes('1969'), o.error)
  const f = job("on: push\njobs:\n  a:\n    runs-on: x\n    steps:\n      - run: false\n  b:\n    needs: a\n    if: failure()\n    runs-on: x\n    steps:\n      - run: echo alarm\n  c:\n    needs: a\n    if: github.ref_name == 'main'\n    runs-on: x\n    steps:\n      - run: echo no\n")
  check('failure() runs, a plain condition is skipped', f.jobs.map((j) => j.status).join() === 'failure,success,skipped', f.error)
}

{
  const t = session()
  const files = (lock: string) => ({ 'package.json': lock, '.github/workflows/l.yml': "on: push\njobs:\n  a:\n    runs-on: x\n    steps:\n      - uses: actions/checkout@v7\n      - uses: actions/cache@v6\n        with:\n          path: .npm\n          key: npm-${{ hashFiles('package.json') }}\n          restore-keys: npm-\n      - run: npm ci\n" })
  const go = (branch: string, lock = '{}') => { trigger(t.repo, 'push', branch, branch, 'abcdef0', files(lock)); return t.repo.runs![t.repo.runs!.length - 1].jobs[0].log.join('\n') }
  check('first run misses the cache', go('a').includes('Cache not found'))
  check('same branch and key hits', go('a').includes('installed from the restored cache'))
  check('a sibling branch cannot see it', go('b').includes('Cache not found'))
  go('main')
  check('every branch can see main’s cache', go('c').includes('Cache restored'))
  check('restore-keys gives a partial match', go('main', '{ }').includes('Cache restored from key'))
  const up = "      - uses: actions/upload-artifact@v7\n        with:\n          name: n\n          path: package.json\n"
  trigger(t.repo, 'push', 'main', 'main', 'abcdef0', { 'package.json': '{}', '.github/workflows/l.yml': 'on: push\njobs:\n  a:\n    runs-on: x\n    steps:\n      - uses: actions/checkout@v7\n' + up + up })
  check('an artifact name can be used once per run', t.repo.runs![t.repo.runs!.length - 1].status === 'failure')
}

{
  check('unlisted permissions are none', !canWrite({ issues: 'write' }) && canWrite('write-all') && !canWrite(undefined))
  const s = base().must('gh secret set K --body hunter2', 'echo "on: push\njobs:\n  a:\n    runs-on: x\n    steps:\n      - run: echo \\$V\n        env:\n          V: ${{ secrets.K }}" > .github/workflows/s.yml', 'git add .', 'git commit -m s', 'git push')
  const log = s.repo.runs![0].jobs[0].log.join('\n')
  check('secret values are masked in logs', log.includes('***') && !log.includes('hunter2'), log)
}

{
  const s = base().must('protect --require-pr', 'echo two > a.txt', 'git commit -am two')
  check('a protected main refuses a direct push', s.do('git push').out.includes('GH006'))
  s.must('git switch -c alt', 'git push -u origin alt', 'gh pr create', 'protect --check test')
  check('a check that never ran blocks as Pending', s.do('gh pr merge 1').out.includes('Pending'))
  s.must('protect --clear', 'protect --up-to-date --review')
  check('a required review blocks', s.do('gh pr merge 1').out.includes('approving review'))
}

{
  const act = "name: Greet\ninputs:\n  who:\n    default: Keeper\nruns:\n  using: composite\n  steps:\n    - run: echo hello ${{ inputs.who }}\n      shell: bash\n"
  const go = (steps: string, action = act) => { const t = session(); trigger(t.repo, 'push', 'main', 'main', 'abcdef0', { '.github/actions/greet/action.yml': action, '.github/workflows/l.yml': `on: push\njobs:\n  a:\n    runs-on: x\n    steps:\n${steps}` }); return t.repo.runs![0] }
  const use = '      - uses: ./.github/actions/greet\n'
  check('a composite action runs after checkout', go('      - uses: actions/checkout@v7\n' + use).jobs[0].log.includes('hello Keeper'))
  check('a local action needs checkout', go(use).status === 'failure')
  check('composite run steps need a shell', go('      - uses: actions/checkout@v7\n' + use, act.replace('      shell: bash\n', '')).status === 'failure')
}

{
  const t = session()
  t.repo.environments = { prod: true }
  trigger(t.repo, 'push', 'main', 'main', 'abcdef0', { '.github/workflows/l.yml': 'on: push\njobs:\n  a:\n    runs-on: x\n    environment: prod\n    steps:\n      - run: echo hi\n  b:\n    needs: a\n    runs-on: x\n    steps:\n      - run: echo after\n' })
  check('a protected environment waits', t.repo.runs![0].status === 'waiting' && t.repo.runs![0].jobs.map((j) => j.status).join() === 'waiting,skipped' && !t.repo.deployments!.length)
  t.must('git status', 'approve 1')
  check('approval runs the job and what needs it', t.repo.runs!.length === 1 && t.repo.runs![0].status === 'success' && t.repo.runs![0].jobs.length === 2 && t.repo.deployments!.length === 1)
}

check('saved repositories survive JSON', (() => { const s = base(); return session(JSON.parse(JSON.stringify(s.repo))).do('git status').code === 0 })())

console.log(`verify:gha — ${passed} passed, ${failures.length} failed`)
if (failures.length) throw new Error(`\n${failures.map((f) => '  ✗ ' + f).join('\n')}`)
