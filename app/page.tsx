import { getProjectsWithGallery } from '@/lib/get-projects';
import PortfolioGallery from '@/components/PortfolioGallery';
import LoadingScreen from '@/components/LoadingScreen';

export default async function Page() {
  const projects = await getProjectsWithGallery();

  return (
    <>
      <LoadingScreen coverImages={projects.slice(0, 4).flatMap((project) => {
        const image = project.thumbnail ?? (project.locked ? project.cover : undefined);
        return image ? [image] : [];
      })} />
      <PortfolioGallery projects={projects} />
    </>
  );
}
