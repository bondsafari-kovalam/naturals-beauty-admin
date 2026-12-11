import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAdmin } from '@/lib/dal'
import { deleteStudentStory, updateStudentStory } from '@/lib/actions/student-stories'
import type { StudentStoryRow } from '@/lib/student-stories'
import { publicSiteUrl } from '@/lib/supabase/env'
import { Alert, Card, PageHeader, buttonClass } from '@/components/ui'
import { ConfirmButton } from '@/components/confirm-button'
import { StoryForm } from '../story-form'
import { loadCourseTitles } from '../load-courses'

export const metadata: Metadata = { title: 'Edit student story' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function EditStudentStoryPage({ params }: PageProps<'/student-stories/[id]'>) {
  const { supabase } = await requireAdmin()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const [{ data, error }, courses] = await Promise.all([supabase.from('student_stories').select('*').eq('id', id).maybeSingle(), loadCourseTitles(supabase)])
  if (error) return <Alert tone="error">Could not load this story: {error.message}</Alert>
  if (!data) notFound()
  const story = data as StudentStoryRow

  return <>
    <Link href="/student-stories" className="mb-4 inline-block text-xs font-bold uppercase tracking-wider text-brand">← All student stories</Link>
    <PageHeader title={`Edit: ${story.student_name}`} description="Update this success story."
      actions={<>
        <Link href={`/student-stories/${story.id}/preview`} className={buttonClass('secondary')}>Preview saved story</Link>
        {story.status === 'published' && <a href={`${publicSiteUrl}/student-stories/${story.slug}`} target="_blank" rel="noreferrer" className={buttonClass('ghost')}>View on website ↗</a>}
      </>} />
    {/* key: a fresh form after each save, so it shows exactly what was saved. */}
    <StoryForm key={story.updated_at} action={updateStudentStory.bind(null, story.id)} story={story} courses={courses} publicSiteUrl={publicSiteUrl} />
    <Card className="mb-24 mt-8 flex flex-col gap-3 border-red-200 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
      <div><h2 className="font-semibold text-ink">Delete story</h2><p className="text-sm text-muted">This removes the story, its uploaded photos and its page from the website. The YouTube video itself is not affected.</p></div>
      <form action={deleteStudentStory.bind(null, story.id)}><ConfirmButton variant="danger" message={`Delete the story of ${story.student_name}?`}>Delete story</ConfirmButton></form>
    </Card>
  </>
}
