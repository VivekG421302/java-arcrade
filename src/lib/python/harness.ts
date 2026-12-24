// Runs the learner's file as main.py and prints a traceback that starts at their own code.
// input() takes the next of the answers given so far; when there is none left, run() returns 'need' so the app can ask and run again.
// The same seed on every re-run keeps random numbers the same between questions.
export const HARNESS = `
class NeedInput(BaseException):
    pass

def run(source, answers='[]', seed=0):
    import json, linecache, random, sys, traceback
    left = json.loads(answers)
    random.seed(seed)
    def ask(prompt=''):
        print(prompt, end='')
        if not left:
            raise NeedInput
        answer = left.pop(0)
        print(answer)
        return answer
    linecache.cache['main.py'] = (len(source), None, source.splitlines(True), 'main.py')
    try:
        exec(compile(source, 'main.py', 'exec'), {'__name__': '__main__', 'input': ask})
        return 'ok'
    except NeedInput:
        return 'need'
    except SystemExit:
        return 'ok'
    except BaseException as e:
        traceback.print_exception(type(e), e, e.__traceback__.tb_next)
        return 'error'
    finally:
        sys.stdout.flush()
        sys.stderr.flush()

def trace(source, limit=200):
    """Run source and record, before each line, every frame's variables. Lists, tuples, dicts and sets become shared boxes."""
    import contextlib, io, json, linecache, sys, types
    steps, out = [], io.StringIO()
    class TooLong(BaseException):
        pass
    def short(v):
        r = repr(v)
        return r if len(r) <= 40 else r[:39] + '…'
    def snap(frame, note=None):
        if len(steps) >= limit:
            raise TooLong
        heap = {}
        def val(v):
            if not isinstance(v, (list, tuple, dict, set)):
                return {'v': short(v)}
            key = str(id(v))
            if key not in heap:
                pairs = list(v.items()) if isinstance(v, dict) else list(enumerate(v))
                items = [[short(k) if isinstance(v, dict) else str(k), short(x)] for k, x in pairs[:12]]
                heap[key] = {'type': type(v).__name__, 'items': items, 'more': max(0, len(pairs) - 12)}
            return {'ref': key}
        frames, f = [], frame
        while f is not None and f.f_code.co_filename == 'main.py':
            names = [[k, val(x)] for k, x in f.f_locals.items()
                     if not k.startswith(('__', '.')) and not isinstance(x, (types.ModuleType, types.FunctionType, type))]
            frames.insert(0, {'name': 'Global' if f.f_code.co_name == '<module>' else f.f_code.co_name + '()', 'vars': names})
            f = f.f_back
        steps.append({'line': frame.f_lineno, 'frames': frames, 'heap': heap, 'out': out.getvalue()[-2000:], 'note': note})
    def local(frame, event, arg):
        if event == 'line':
            snap(frame)
        elif event == 'return':
            if frame.f_code.co_name == '<module>':
                snap(frame, 'end')
            else:
                snap(frame, 'returns ' + short(arg))
        return local
    def tracer(frame, event, arg):
        return local if frame.f_code.co_filename == 'main.py' else None
    error = None
    linecache.cache['main.py'] = (len(source), None, source.splitlines(True), 'main.py')
    try:
        code = compile(source, 'main.py', 'exec')
        with contextlib.redirect_stdout(out):
            sys.settrace(tracer)
            try:
                exec(code, {'__name__': '__main__'})
            finally:
                sys.settrace(None)
    except TooLong:
        error = 'Stopped after %d steps.' % limit
    except BaseException as e:
        error = type(e).__name__ + ': ' + str(e)
    return json.dumps({'steps': steps, 'error': error})
`
