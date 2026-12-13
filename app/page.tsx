import { getProjectsWithGallery } from '@/lib/get-projects';
import PortfolioGallery from '@/components/PortfolioGallery';
import LoadingScreen from '@/components/LoadingScreen';

export default async function Page() {
  const projects = await getProjectsWithGallery();

  return (
    <>
      <LoadingScreen coverImages={projects.flatMap((project) => project.cover ? [project.cover] : [])} />
      <PortfolioGallery projects={projects} />
    </>
  );
}
