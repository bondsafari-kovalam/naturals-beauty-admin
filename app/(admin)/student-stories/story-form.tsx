'use client'

import Link from 'next/link'
import { useActionState, useEffect, useRef, useState, type ReactNode } from 'react'
import type { CourseFormState } from '@/lib/actions/courses'
import { checkStudentStorySlug, uploadStoryImage, type SlugCheck } from '@/lib/actions/student-stories'
import { formatDate, slugify } from '@/lib/blog'
import { STORY_FORM_KEYS, YOUTUBE_URL_MESSAGE, parseYouTubeUrl, statusTone, youtubeEmbedUrl, type StudentStoryRow } from '@/lib/student-stories'
import { Badge, Card, Field, buttonClass, inputClass } from '@/components/ui'
import { FormErrorSummary } from '@/components/form-error-summary'
import { ImageField } from '../blog/image-field'
import { StoryPreview } from './story-preview'

type Props = {
  action: (prev: CourseFormState, formData: FormData) => Promise<CourseFormState>
  story?: StudentStoryRow
  /** Course titles from the Courses section, offered as suggestions. */
  courses: string[]
  publicSiteUrl: string
}

type Key = (typeof STORY_FORM_KEYS)[number]
type Values = Record<Key, string>

function initialValues(story?: StudentStoryRow): Values {
  const values = Object.fromEntries(STORY_FORM_KEYS.map((key) => [key, ''])) as Values
  if (!story) return { ...values, status: 'draft' }
  for (const key of STORY_FORM_KEYS) values[key] = story[key] === null || story[key] === undefined ? '' : String(story[key])
  return values
}

export function StoryForm({ action, story, courses, publicSiteUrl }: Props) {
  const [state, formAction, pending] = useActionState(action, {})
  const errors = state.fieldErrors ?? {}
  const invalid = (name: string) => (errors[name] ? { 'aria-invalid': true, 'aria-describedby': `${name}-error` } : {})

  const [values, setValues] = useState<Values>(() => initialValues(story))
  const [featured, setFeatured] = useState(story?.is_featured ?? false)
  const [slugEdited, setSlugEdited] = useState(Boolean(story))
  const [slugCheck, setSlugCheck] = useState<SlugCheck | null>(null)
  const [uploads, setUploads] = useState(0)
  const [dirty, setDirty] = useState(false)
  const submitting = useRef(false)
  const previewRef = useRef<HTMLDialogElement>(null)

  // Every field is controlled, so what was typed stays on screen when a save fails.
  const set = (key: Key, value: string) => {
    setValues((current) => {
      const next = { ...current, [key]: value }
      // The page address follows the student's name and company until the admin edits it.
      if (!slugEdited && (key === 'student_name' || key === 'company_name')) next.slug = slugify(`${next.student_name} ${next.company_name}`)
      return next
    })
    if (!dirty) setDirty(true)
  }
  const text = (key: Key) => ({ id: key, name: key, value: values[key], onChange: (event: { target: { value: string } }) => set(key, event.target.value), ...invalid(key) })

  const uploading = uploads > 0
  const trackUpload = (busy: boolean) => setUploads((n) => n + (busy ? 1 : -1))
  const isPublished = story?.status === 'published'
  const status = story?.status ?? 'draft'
  const video = parseYouTubeUrl(values.video_url)
  const videoError = errors.video_url ?? (values.video_url.trim() && !video ? YOUTUBE_URL_MESSAGE : undefined)
  const pageUrl = `${publicSiteUrl}/student-stories/${values.slug || 'student-name-company'}`

  // The action failed: the page didn't navigate, so allow the unsaved-changes warning again.
  useEffect(() => { if (state.error) submitting.current = false }, [state])

  // Warn before leaving with unsaved changes: closing the tab, reloading, or clicking a link in the admin.
  useEffect(() => {
    if (!dirty) return
    const beforeUnload = (event: BeforeUnloadEvent) => { if (!submitting.current) event.preventDefault() }
    const click = (event: MouseEvent) => {
      const link = (event.target as HTMLElement).closest('a[href]')
      if (!link || submitting.current || link.getAttribute('target') === '_blank' || event.defaultPrevented) return
      if (!window.confirm('You have unsaved changes. Leave this page and lose them?')) { event.preventDefault(); event.stopPropagation() }
    }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('click', click, true)
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('click', click, true) }
  }, [dirty])

  async function verifySlug(value: string) {
    if (!value) { setSlugCheck(null); return }
    setSlugCheck(await checkStudentStorySlug(value, story?.id))
  }

  const image = (key: 'student_photo' | 'company_logo' | 'company_photo', props: { emptyHint: string; aspectClass: string; fitClass?: string }) => (
    // valueId: the "required" check and the error summary look at the saved image link, not the file picker.
    <ImageField name={key} valueId={key} value={values[key]} onChange={(value) => set(key, value)} onUploadingChange={trackUpload} publicSiteUrl={publicSiteUrl}
      uploadAction={uploadStoryImage} error={errors[key]} {...props} />
  )

  return (
    <form action={formAction} onSubmit={() => { submitting.current = true }} className="flex flex-col gap-6 pb-28" noValidate>
      <FormErrorSummary message={state.error} fieldErrors={state.fieldErrors} />

      <Section title="Student information" description="Who the story is about. The photo is shown on the story card and page.">
        <div className="grid gap-5 md:col-span-2 md:grid-cols-[220px_1fr]">
          <Field label="Student profile photo" name="student_photo" required error={undefined} hint="A clear portrait works best (square or 4:5).">
            {image('student_photo', { aspectClass: 'aspect-4/5', emptyHint: 'No photo yet. JPG, PNG, WebP or AVIF; large images are compressed automatically.' })}
          </Field>
          <div className="grid content-start gap-5 md:grid-cols-2">
            <div className="md:col-span-2">
              <Field label="Student full name" name="student_name" required error={errors.student_name}>
                <input {...text('student_name')} className={inputClass} maxLength={120} onBlur={() => { if (!slugEdited) void verifySlug(values.slug) }} />
              </Field>
            </div>
            <Field label="Course completed" name="course_completed" error={errors.course_completed} hint="Pick a course or type one.">
              <input {...text('course_completed')} className={inputClass} maxLength={200} list="story-course-suggestions" />
            </Field>
            <datalist id="story-course-suggestions">{courses.map((course) => <option key={course} value={course} />)}</datalist>
            <Field label="Graduation year" name="graduation_year" error={errors.graduation_year}>
              <input {...text('graduation_year')} className={inputClass} type="number" inputMode="numeric" min={1990} max={2100} placeholder={String(new Date().getFullYear())} />
            </Field>
            <div className="md:col-span-2">
              <Field label="Student location" name="student_location" error={errors.student_location} hint="e.g. Alappuzha">
                <input {...text('student_location')} className={inputClass} maxLength={120} />
              </Field>
            </div>
          </div>
        </div>
      </Section>

      <Section title="Placement / company" description="Where the student works now.">
        <Field label="Company / salon name" name="company_name" required error={errors.company_name}>
          <input {...text('company_name')} className={inputClass} maxLength={160} onBlur={() => { if (!slugEdited) void verifySlug(values.slug) }} />
        </Field>
        <Field label="Job position / designation" name="job_position" required error={errors.job_position} hint="e.g. Senior Makeup Artist">
          <input {...text('job_position')} className={inputClass} maxLength={160} />
        </Field>
        <Field label="Company location" name="company_location" required error={errors.company_location} hint="e.g. Kochi, Kerala or Dubai, UAE">
          <input {...text('company_location')} className={inputClass} maxLength={160} />
        </Field>
        <Field label="Company website" name="company_website" error={errors.company_website}>
          <input {...text('company_website')} className={inputClass} maxLength={300} type="url" inputMode="url" placeholder="https://" />
        </Field>
        <Field label="Company Instagram" name="company_instagram" error={errors.company_instagram} hint="Profile link or @handle">
          <input {...text('company_instagram')} className={inputClass} maxLength={300} placeholder="https://www.instagram.com/…" />
        </Field>
        <div className="hidden md:block" />
        <Field label="Company logo" name="company_logo" error={undefined} hint="Shown whole on a white background; a transparent PNG is ideal.">
          {image('company_logo', { aspectClass: 'aspect-3/2', fitClass: 'object-contain p-4', emptyHint: 'No logo yet.' })}
        </Field>
        <Field label="Company cover / workplace photo" name="company_photo" error={undefined} hint="The salon or the student at work. Landscape works best.">
          {image('company_photo', { aspectClass: 'aspect-video', emptyHint: 'No workplace photo yet.' })}
        </Field>
      </Section>

      <Section title="Career success story" description="Plain text. Leave a blank line between paragraphs.">
        <div className="md:col-span-2">
          <Field label="Story title" name="story_title" error={errors.story_title} hint="e.g. From our classroom to Dubai’s top salon. When empty, the student’s name is used.">
            <input {...text('story_title')} className={inputClass} maxLength={200} />
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field label="Short description" name="short_description" error={errors.short_description} hint={`Shown on the story card and at the top of the page. ${values.short_description.length}/400`}>
            <textarea {...text('short_description')} className={`${inputClass} min-h-20`} maxLength={400} />
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field label="Full success story / career journey" name="success_story" error={errors.success_story}>
            <textarea {...text('success_story')} className={`${inputClass} min-h-56`} maxLength={12000} />
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field label="Student testimonial / experience" name="testimonial" error={errors.testimonial} hint="In the student’s own words; shown as a quote.">
            <textarea {...text('testimonial')} className={`${inputClass} min-h-24`} maxLength={2000} />
          </Field>
        </div>
      </Section>

      <Section title="Success story video" description="Upload the video to YouTube first, then paste its link here. Videos are not uploaded to this panel.">
        <div className="flex flex-col gap-3">
          <Field label="Success story video URL" name="video_url" error={videoError} hint={video ? `✓ YouTube ${video.isShort ? 'Short' : 'video'} found (ID ${video.id}).` : 'YouTube video, Shorts or embed link. Leave empty if there is no video.'}>
            <input {...text('video_url')} {...(videoError ? { 'aria-invalid': true, 'aria-describedby': 'video_url-error' } : {})} className={inputClass} maxLength={300} type="url" inputMode="url" placeholder="https://www.youtube.com/watch?v=…" />
          </Field>
          {values.video_url && <button type="button" className={buttonClass('ghost', 'self-start')} onClick={() => set('video_url', '')}>Remove video</button>}
        </div>
        <div className={`flex items-center justify-center overflow-hidden rounded border border-dashed border-line bg-soft text-center text-sm text-muted ${video?.isShort ? 'mx-auto aspect-9/16 w-full max-w-55' : 'aspect-video'}`}>
          {video
            ? <iframe src={youtubeEmbedUrl(video)} title="Video preview" className="h-full w-full border-0" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
            : <p className="px-6">Video preview appears here.</p>}
        </div>
      </Section>

      <Section title="Publishing" description="Drafts are never visible on the website. Only published stories appear on the Student Stories page.">
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-bold uppercase tracking-wider text-ink">Current status</span>
          <span><Badge tone={statusTone[status]}>{status}</Badge></span>
        </div>
        <label className="flex items-center gap-3 self-end text-sm">
          <input type="checkbox" name="is_featured" checked={featured} onChange={(event) => { setFeatured(event.target.checked); if (!dirty) setDirty(true) }} className="h-4 w-4 accent-brand-deep" />
          <span><strong className="text-ink">Featured story</strong><span className="block text-xs text-muted">Shown first and highlighted on the Student Stories page.</span></span>
        </label>
        <Field label="Display order" name="display_order" error={errors.display_order} hint="1 shows first. Featured stories always come before the others. Leave empty to list the story after the numbered ones, newest first.">
          <input {...text('display_order')} className={inputClass} type="number" min={1} inputMode="numeric" placeholder="Not set" />
        </Field>
        <Field label="Page address" name="slug" required error={errors.slug ?? (slugCheck && !slugCheck.available ? slugCheck.message : undefined)}
          hint={slugCheck?.available ? `✓ ${slugCheck.message} ${pageUrl}` : pageUrl}>
          <input id="slug" name="slug" className={inputClass} value={values.slug} maxLength={120} {...invalid('slug')}
            onChange={(event) => { set('slug', event.target.value); setSlugEdited(true); setSlugCheck(null) }}
            onBlur={() => void verifySlug(values.slug)} />
        </Field>
        {isPublished && story && values.slug !== story.slug && <p className="text-xs text-amber-700 md:col-span-2">Changing the address of a published story breaks existing links to it.</p>}
        {story && <p className="text-xs text-muted md:col-span-2">Created {formatDate(story.created_at, true)} · Last updated {formatDate(story.updated_at, true)}</p>}
      </Section>

      {/* Action bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 px-4 py-3 backdrop-blur lg:left-60">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-xs text-muted" role="status">{uploading ? 'Uploading image…' : pending ? 'Saving…' : dirty ? 'Unsaved changes' : ''}</span>
          <Link href="/student-stories" className={buttonClass('ghost')}>Cancel</Link>
          <button type="button" className={buttonClass('secondary')} onClick={() => previewRef.current?.showModal()}>Preview</button>
          {isPublished
            ? <>
                <StatusButton status="draft" variant="secondary" disabled={pending || uploading}>Unpublish to draft</StatusButton>
                <StatusButton status="published" disabled={pending || uploading}>Save changes</StatusButton>
              </>
            : <>
                <StatusButton status="draft" variant="secondary" disabled={pending || uploading}>Save draft</StatusButton>
                <StatusButton status="published" disabled={pending || uploading}>Publish</StatusButton>
              </>}
        </div>
      </div>

      <dialog ref={previewRef} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}
        className="m-auto h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-5xl rounded-md border border-line bg-white p-0 shadow-[0_24px_60px_#29242d33] backdrop:bg-ink/40">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-soft px-5 py-3">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-deep">Preview · not saved yet</p>
          <button type="button" className={buttonClass('secondary', 'min-h-8 px-3')} onClick={() => previewRef.current?.close()}>Close</button>
        </div>
        <div className="p-6">
          <StoryPreview publicSiteUrl={publicSiteUrl} story={{ ...values, is_featured: featured }} />
        </div>
      </dialog>
    </form>
  )
}

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="font-display text-2xl text-ink">{title}</h2>
      <p className="mt-1 text-sm text-muted">{description}</p>
      <div className="mt-5 grid gap-5 md:grid-cols-2">{children}</div>
    </Card>
  )
}

function StatusButton({ status, variant = 'primary', disabled, children }: { status: 'draft' | 'published'; variant?: 'primary' | 'secondary'; disabled?: boolean; children: ReactNode }) {
  return <button type="submit" name="status" value={status} disabled={disabled} className={buttonClass(variant)}>{children}</button>
}
