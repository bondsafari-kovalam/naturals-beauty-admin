import { imageSrc } from '@/lib/blog'
import { paragraphs, parseYouTubeUrl, youtubeEmbedUrl } from '@/lib/student-stories'

export type PreviewStory = {
  student_name: string
  student_photo: string
  course_completed: string
  graduation_year: string
  student_location: string
  company_name: string
  company_logo: string
  company_photo: string
  job_position: string
  company_location: string
  company_website: string
  company_instagram: string
  story_title: string
  short_description: string
  success_story: string
  testimonial: string
  video_url: string
  is_featured: boolean
}

/* eslint-disable @next/next/no-img-element */
// Approximates the public story page (/student-stories/<slug>) so admins can check a story before publishing.
// Text is rendered as text (never HTML), exactly like the website does.
export function StoryPreview({ story, publicSiteUrl }: { story: PreviewStory; publicSiteUrl: string }) {
  const video = parseYouTubeUrl(story.video_url)
  const course = [story.course_completed, story.graduation_year && `Class of ${story.graduation_year}`].filter(Boolean).join(' · ')
  const storyParagraphs = paragraphs(story.success_story)
  return (
    <article className="mx-auto max-w-4xl px-1 py-4">
      <div className="grid items-center gap-8 md:grid-cols-[260px_1fr]">
        <div className="aspect-4/5 overflow-hidden rounded-md bg-lavender">
          {story.student_photo ? <img src={imageSrc(story.student_photo, publicSiteUrl)} alt="" className="h-full w-full object-cover" /> : <p className="flex h-full items-center justify-center text-sm text-muted">Student photo</p>}
        </div>
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-brand">
            Student story{story.is_featured ? ' · Featured' : ''}
          </p>
          <h1 className="mt-4 font-display text-4xl leading-tight tracking-tight text-ink sm:text-5xl">{story.story_title || story.student_name || 'Student name'}</h1>
          {story.short_description && <p className="mt-4 font-display text-xl leading-relaxed text-muted">{story.short_description}</p>}
          <p className="mt-5 text-sm text-ink"><strong>{story.student_name || 'Student name'}</strong>{course && <span className="text-muted"> · {course}</span>}{story.student_location && <span className="text-muted"> · {story.student_location}</span>}</p>
          <p className="mt-2 text-sm text-brand-deep"><strong>{story.job_position || 'Job position'}</strong> at <strong>{story.company_name || 'Company'}</strong>{story.company_location && <span className="text-muted"> · {story.company_location}</span>}</p>
        </div>
      </div>

      <section className="mt-10 grid gap-6 rounded-md border border-line bg-soft p-6 md:grid-cols-[1fr_1.2fr]">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-brand">Placement</p>
          <div className="mt-4 flex items-center gap-4">
            {story.company_logo && <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded border border-line bg-white p-1.5"><img src={imageSrc(story.company_logo, publicSiteUrl)} alt="" className="h-full w-full object-contain" /></span>}
            <div>
              <p className="font-display text-2xl text-ink">{story.company_name || 'Company'}</p>
              <p className="text-sm text-muted">{[story.job_position, story.company_location].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
          <p className="mt-4 flex flex-wrap gap-3 text-xs font-bold uppercase tracking-wider text-brand-deep">
            {story.company_website && <span>Website ↗</span>}
            {story.company_instagram && <span>Instagram ↗</span>}
          </p>
        </div>
        {story.company_photo && <div className="aspect-video overflow-hidden rounded bg-lavender"><img src={imageSrc(story.company_photo, publicSiteUrl)} alt="" className="h-full w-full object-cover" /></div>}
      </section>

      {(storyParagraphs.length > 0 || story.testimonial) && (
        <section className="mx-auto mt-10 max-w-2xl">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-brand">Career journey</p>
          {storyParagraphs.map((text, i) => <p key={i} className="mt-4 text-base leading-8 text-muted">{text}</p>)}
          {story.testimonial && <blockquote className="mt-8 border-l-[3px] border-brand pl-6 font-display text-2xl italic leading-snug text-brand-deep">“{story.testimonial}”<span className="mt-3 block font-sans text-xs not-italic text-muted">— {story.student_name || 'Student'}</span></blockquote>}
        </section>
      )}

      {video && (
        <section className="mx-auto mt-10 max-w-2xl">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-brand">Success story video{video.isShort ? ' · Short' : ''}</p>
          <div className={`mt-4 overflow-hidden rounded-md bg-ink ${video.isShort ? 'mx-auto aspect-9/16 max-w-xs' : 'aspect-video'}`}>
            <iframe src={youtubeEmbedUrl(video)} title={`${story.student_name || 'Student'} success story video`} className="h-full w-full border-0"
              allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
          </div>
        </section>
      )}
    </article>
  )
}
