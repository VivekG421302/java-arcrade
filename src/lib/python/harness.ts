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
`
