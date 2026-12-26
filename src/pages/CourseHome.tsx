import { useEffect } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { useCourse } from '../hooks/useCourse'
import { COURSE_IDS, type CourseId } from '../lib/content'
import Landing from './Landing'

/** /course/:id selects that course, then shows its home page. */
export default function CourseHome() {
  const { id } = useParams()
  const { course, setCourse } = useCourse()
  const known = COURSE_IDS.includes(id as CourseId)
  // follows the URL only (deep link, Back button): the switcher changes course and URL together
  useEffect(() => { if (known) setCourse(id as CourseId) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!known) return <Navigate to="/" replace />
  return id === course ? <Landing /> : null
}
