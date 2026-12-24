// Runs the learner's file as main.py and prints a traceback that starts at their own code.
export const HARNESS = `
def run(source):
    import linecache, sys, traceback
    linecache.cache['main.py'] = (len(source), None, source.splitlines(True), 'main.py')
    try:
        exec(compile(source, 'main.py', 'exec'), {'__name__': '__main__'})
        return True
    except SystemExit:
        return True
    except BaseException as e:
        traceback.print_exception(type(e), e, e.__traceback__.tb_next)
        return False
    finally:
        sys.stdout.flush()
        sys.stderr.flush()
`
