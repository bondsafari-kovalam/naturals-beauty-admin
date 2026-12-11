import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireAdmin } from '@/lib/dal'
import { setStudentStoryPublished } from '@/lib/actions/student-stories'
import { statusTone, type StudentStoryRow } from '@/lib/student-stories'
import { publicSiteUrl } from '@/lib/supabase/env'
import { Alert, Badge, Card, buttonClass } from '@/components/ui'
import { ConfirmButton } from '@/components/confirm-button'
import { StoryPreview } from '../../story-preview'

export const metadata: Metadata = { title: 'Preview student story', robots: { index: false, follow: false } }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Admin-only preview of the saved story, including drafts that visitors can't see yet.
export default async function StudentStoryPreviewPage({ params }: PageProps<'/student-stories/[id]/preview'>) {
  const { supabase } = await requireAdmin()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const { data, error } = await supabase.from('student_stories').select('*').eq('id', id).maybeSingle()
  if (error) return <Alert tone="error">Could not load this story: {error.message}</Alert>
  if (!data) notFound()
  const story = data as StudentStoryRow
  const back = `/student-stories/${story.id}/preview`
  const text = (value: string | number | null) => (value === null ? '' : String(value))

  return <>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <Link href="/student-stories" className="text-xs font-bold uppercase tracking-wider text-brand">← All student stories</Link>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={statusTone[story.status]}>{story.status}</Badge>
        <Link href={`/student-stories/${story.id}`} className={buttonClass('secondary')}>Edit story</Link>
        <form action={setStudentStoryPublished.bind(null, story.id, story.status === 'draft', back)}>
          {story.status === 'draft'
            ? <button type="submit" className={buttonClass()}>Publish</button>
            : <ConfirmButton variant="secondary" message={`Unpublish the story of ${story.student_name}? It moves to drafts and disappears from the website.`}>Unpublish</ConfirmButton>}
        </form>
        {story.status === 'published' && <a href={`${publicSiteUrl}/student-stories/${story.slug}`} target="_blank" rel="noreferrer" className={buttonClass('ghost')}>View on website ↗</a>}
      </div>
    </div>
    {story.status === 'draft' && <div className="mb-4"><Alert tone="info">This is a draft. Visitors cannot see it until it is published.</Alert></div>}
    <Card className="p-5 sm:p-10">
      <StoryPreview publicSiteUrl={publicSiteUrl} story={{
        student_name: story.student_name, student_photo: story.student_photo, course_completed: text(story.course_completed), graduation_year: text(story.graduation_year),
        student_location: text(story.student_location), company_name: story.company_name, company_logo: text(story.company_logo), company_photo: text(story.company_photo),
        job_position: story.job_position, company_location: story.company_location, company_website: text(story.company_website), company_instagram: text(story.company_instagram),
        story_title: text(story.story_title), short_description: text(story.short_description), success_story: text(story.success_story), testimonial: text(story.testimonial),
        video_url: text(story.video_url), is_featured: story.is_featured,
      }} />
    </Card>
  </>
}
