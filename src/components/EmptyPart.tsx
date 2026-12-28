import { Link } from 'react-router-dom'
import { courseHome } from '../courses/registry'
import { useCourse } from '../hooks/useCourse'

/** A course page reached (by link, or by switching course) in a course that has no such part yet. */
export default function EmptyPart({ title }: { title: string }) {
  const { meta } = useCourse()
  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      <p className="mt-3 text-slate-600 dark:text-slate-400">The {meta.name} course does not have this part yet. The lessons are ready on the course home.</p>
      <Link to={courseHome(meta.id)} className="mt-6 inline-flex min-h-[44px] items-center rounded-md bg-sky-600 px-5 font-medium text-white hover:bg-sky-500">Go to the {meta.name} course</Link>
    </div>
  )
}
