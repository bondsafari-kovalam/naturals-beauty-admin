import type { Metadata } from 'next'
import Link from 'next/link'
import { requireAdmin } from '@/lib/dal'
import { createStudentStory } from '@/lib/actions/student-stories'
import { publicSiteUrl } from '@/lib/supabase/env'
import { PageHeader } from '@/components/ui'
import { StoryForm } from '../story-form'
import { loadCourseTitles } from '../load-courses'

export const metadata: Metadata = { title: 'New student story' }

export default async function NewStudentStoryPage() {
  const { supabase } = await requireAdmin()
  const courses = await loadCourseTitles(supabase)
  return <>
    <Link href="/student-stories" className="mb-4 inline-block text-xs font-bold uppercase tracking-wider text-brand">← All student stories</Link>
    <PageHeader title="New student story" description="Add a past student’s career success story. Save it as a draft to check it first; only published stories appear on the website." />
    <StoryForm action={createStudentStory} courses={courses} publicSiteUrl={publicSiteUrl} />
  </>
}
