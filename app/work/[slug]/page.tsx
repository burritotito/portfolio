import { getProjectsWithGallery } from '@/lib/get-projects';
import PortfolioGallery from '@/components/PortfolioGallery';
import LoadingScreen from '@/components/LoadingScreen';

export default async function WorkSlugPage(props: PageProps<'/work/[slug]'>) {
  const { slug } = await props.params;
  const projects = await getProjectsWithGallery();
  const project = projects.find((entry) => entry.slug === slug);
  const image = project?.thumbnail ?? (project?.locked ? project.cover : undefined);

  return (
    <>
      <LoadingScreen coverImages={image ? [image] : []} />
      <PortfolioGallery projects={projects} initialSlug={slug} />
    </>
  );
}
