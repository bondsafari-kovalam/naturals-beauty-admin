import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/dal'
import { deleteStudentStory, setStudentStoryFeatured, setStudentStoryPublished } from '@/lib/actions/student-stories'
import { formatDate, imageSrc } from '@/lib/blog'
import { statusTone, type StudentStoryRow } from '@/lib/student-stories'
import { publicSiteUrl } from '@/lib/supabase/env'
import { Alert, Badge, Card, EmptyState, PageHeader, Pagination, buttonClass, inputClass } from '@/components/ui'
import { FilterForm } from '@/components/filter-form'
import { ConfirmButton } from '@/components/confirm-button'

export const metadata: Metadata = { title: 'Student Stories' }

const PAGE_SIZE = 10
const LIST_COLUMNS = 'id, slug, student_name, student_photo, course_completed, graduation_year, company_name, job_position, company_location, video_url, status, is_featured, display_order, updated_at'

// PostgREST's or()/ilike filters treat , ( ) as syntax, and % * as wildcards; strip them from user input.
const cleanSearch = (value: string) => value.replace(/[,()%*\\:"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)

type ListRow = Pick<StudentStoryRow, 'id' | 'slug' | 'student_name' | 'student_photo' | 'course_completed' | 'graduation_year' | 'company_name' | 'job_position' | 'company_location' | 'video_url' | 'status' | 'is_featured' | 'display_order' | 'updated_at'>

export default async function StudentStoriesAdminPage({ searchParams }: PageProps<'/student-stories'>) {
  const { supabase } = await requireAdmin()
  const params = await searchParams
  const q = cleanSearch(String(params.q ?? ''))
  const course = String(params.course ?? '').slice(0, 200)
  const year = /^\d{4}$/.test(String(params.year ?? '')) ? String(params.year) : ''
  const status = params.status === 'published' || params.status === 'draft' ? params.status : ''
  const page = Math.max(1, Number.parseInt(String(params.page ?? '1'), 10) || 1)

  // GET with limit(0) instead of HEAD: HEAD responses hide errors such as a missing table.
  const count = () => supabase.from('student_stories').select('id', { count: 'exact' }).limit(0)
  let query = supabase.from('student_stories').select(LIST_COLUMNS, { count: 'exact' })
  if (q) query = query.or(`student_name.ilike.%${q}%,company_name.ilike.%${q}%`)
  if (course) query = query.eq('course_completed', course)
  if (year) query = query.eq('graduation_year', Number(year))
  if (status) query = query.eq('status', status)

  const [list, total, published, drafts, featured, options] = await Promise.all([
    // Same order as the website: featured first, then display order (empty = after the numbered ones), newest first.
    query.order('is_featured', { ascending: false }).order('display_order', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    count(),
    count().eq('status', 'published'),
    count().eq('status', 'draft'),
    count().eq('is_featured', true),
    // Filter choices come from the stories themselves (a small table).
    supabase.from('student_stories').select('course_completed, graduation_year').limit(1000),
  ])

  // A page past the end (e.g. an old link) is a PostgREST range error, not an empty list: start over.
  if (page > 1 && (list.error?.code === 'PGRST103' || (!list.error && (list.data ?? []).length === 0))) redirect('/student-stories')

  const stories = (list.data ?? []) as ListRow[]
  const courses = [...new Set((options.data ?? []).map((row) => row.course_completed).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b))
  const years = [...new Set((options.data ?? []).map((row) => row.graduation_year).filter((value): value is number => typeof value === 'number'))].sort((a, b) => b - a)
  const filtered = Boolean(q || course || year || status)
  const filterParams = { ...(q && { q }), ...(course && { course }), ...(year && { year }), ...(status && { status }) }
  const pageHref = (p: number) => `/student-stories?${new URLSearchParams({ ...filterParams, page: String(p) })}`
  // List actions come back to this exact view (filters and page kept).
  const here = `/student-stories${filtered || page > 1 ? `?${new URLSearchParams({ ...filterParams, ...(page > 1 && { page: String(page) }) })}` : ''}`
  const missingTable = list.error?.code === 'PGRST205' || list.error?.code === '42P01'
  const stats = [
    { label: 'Total stories', value: total.count, href: '/student-stories' },
    { label: 'Published', value: published.count, href: '/student-stories?status=published' },
    { label: 'Drafts', value: drafts.count, href: '/student-stories?status=draft' },
    { label: 'Featured', value: featured.count, href: '/student-stories' },
  ]

  return <>
    <PageHeader title="Student Stories" description="Career success stories of past students: where they work now, their journey and an optional YouTube video. Published stories appear on the website’s Student Stories page."
      actions={<Link href="/student-stories/new" className={buttonClass()}>+ Add student story</Link>} />
    {list.error && <div className="mb-4"><Alert tone="error">{missingTable ? 'The student stories table is not set up yet. Run supabase/migrations/016_student_stories.sql (website project) in the Supabase SQL Editor, then reload this page.' : `Could not load student stories: ${list.error.message}`}</Alert></div>}

    {!missingTable && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {stats.map((stat) => (
        <Link key={stat.label} href={stat.href} className="rounded-md border border-line bg-white p-5 transition-colors hover:border-brand">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted">{stat.label}</p>
          <p className="mt-2 font-display text-4xl text-brand">{stat.value ?? '—'}</p>
        </Link>
      ))}
    </div>}

    <FilterForm className="mb-4 mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_200px_130px_150px_auto]">
      <label className="sr-only" htmlFor="q">Search by student or company</label>
      <input id="q" name="q" defaultValue={q} placeholder="Search student or company" className={inputClass} />
      <label className="sr-only" htmlFor="course">Course</label>
      <select id="course" name="course" defaultValue={course} className={inputClass}>
        <option value="">All courses</option>
        {courses.map((value) => <option key={value} value={value}>{value}</option>)}
      </select>
      <label className="sr-only" htmlFor="year">Graduation year</label>
      <select id="year" name="year" defaultValue={year} className={inputClass}>
        <option value="">All years</option>
        {years.map((value) => <option key={value} value={value}>{value}</option>)}
      </select>
      <label className="sr-only" htmlFor="status">Status</label>
      <select id="status" name="status" defaultValue={status} className={inputClass}>
        <option value="">All statuses</option><option value="published">Published</option><option value="draft">Drafts</option>
      </select>
      <div className="flex gap-2"><button type="submit" className={buttonClass('secondary')}>Filter</button>{filtered && <Link href="/student-stories" className={buttonClass('ghost')}>Clear</Link>}</div>
    </FilterForm>

    {!list.error && stories.length === 0
      ? <EmptyState title={filtered ? 'No stories match these filters.' : 'No student stories yet.'}>{filtered ? <Link className="text-brand underline" href="/student-stories">Clear filters</Link> : <Link className="text-brand underline" href="/student-stories/new">Add the first success story</Link>}</EmptyState>
      : !list.error && <Card className="overflow-x-auto">
        <table className="w-full min-w-[1040px] text-left text-sm">
          <thead className="border-b border-line bg-soft text-[10px] font-bold uppercase tracking-wider text-muted">
            <tr><th className="px-4 py-3">Student</th><th className="px-4 py-3">Placement</th><th className="px-4 py-3">Course</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Order</th><th className="px-4 py-3">Updated</th><th className="px-4 py-3 text-right">Actions</th></tr>
          </thead>
          <tbody>{stories.map((story) => (
            <tr key={story.id} className="border-b border-line align-middle last:border-0">
              <td className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-lavender">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imageSrc(story.student_photo, publicSiteUrl)} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </span>
                  <span className="min-w-0">
                    <Link href={`/student-stories/${story.id}`} className="font-display text-base text-ink hover:text-brand">{story.student_name}</Link>
                    {story.video_url && <span className="ml-2 align-middle"><Badge>Video</Badge></span>}
                    <span className="block truncate text-xs text-muted">/student-stories/{story.slug}</span>
                  </span>
                </div>
              </td>
              <td className="px-4 py-3"><span className="text-ink">{story.company_name}</span><span className="block text-xs text-muted">{story.job_position} · {story.company_location}</span></td>
              <td className="px-4 py-3 text-muted">{story.course_completed ?? '—'}{story.graduation_year && <span className="block text-xs">Class of {story.graduation_year}</span>}</td>
              <td className="px-4 py-3"><span className="flex flex-wrap gap-1.5"><Badge tone={statusTone[story.status]}>{story.status}</Badge>{story.is_featured && <Badge tone="brand">Featured</Badge>}</span></td>
              <td className="px-4 py-3 text-muted">{story.display_order ?? '—'}</td>
              <td className="px-4 py-3 text-muted">{formatDate(story.updated_at)}</td>
              <td className="px-4 py-3"><div className="flex justify-end gap-2">
                <Link href={`/student-stories/${story.id}`} className={buttonClass('secondary', 'min-h-8 px-3')}>Edit</Link>
                <Link href={`/student-stories/${story.id}/preview`} className={buttonClass('ghost', 'min-h-8 px-3')}>Preview</Link>
                <form action={setStudentStoryFeatured.bind(null, story.id, !story.is_featured, here)}>
                  <button type="submit" className={buttonClass('ghost', 'min-h-8 px-3')} title={story.is_featured ? 'Stop highlighting this story' : 'Show this story first and highlighted'}>{story.is_featured ? 'Unfeature' : 'Feature'}</button>
                </form>
                <form action={setStudentStoryPublished.bind(null, story.id, story.status === 'draft', here)}>
                  {story.status === 'draft'
                    ? <button type="submit" className={buttonClass('primary', 'min-h-8 px-3')}>Publish</button>
                    : <ConfirmButton variant="secondary" message={`Unpublish the story of ${story.student_name}? It moves to drafts and disappears from the website.`}>Unpublish</ConfirmButton>}
                </form>
                <form action={deleteStudentStory.bind(null, story.id)}><ConfirmButton variant="danger" message={`Delete the story of ${story.student_name}?`}>Delete</ConfirmButton></form>
              </div></td>
            </tr>
          ))}</tbody>
        </table>
      </Card>}
    <Pagination page={page} pageSize={PAGE_SIZE} total={list.count ?? 0} href={pageHref} />
  </>
}
