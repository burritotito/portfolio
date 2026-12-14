import { projects as baseProjects } from '@/data/projects';
import { discoverSupportingImages, discoverPosters, hasPublicWorkDirectory } from '@/lib/discover-images';
import { hasPortfolioAccess } from '@/lib/portfolio-access';
import type { ProjectWithGallery } from '@/components/PortfolioGallery';

export async function getProjectsWithGallery(): Promise<ProjectWithGallery[]> {
  const unlocked = baseProjects.some((project) => project.privateMedia) && await hasPortfolioAccess();

  return baseProjects.map(({ privateMedia, ...project }) => {
    if (!privateMedia) {
      const posters = discoverPosters(project.slug);
      const image = /\.mp4$/i.test(project.cover) ? posters[project.cover] : project.cover;
      const thumbnail = image?.startsWith('/work/')
        ? image.replace('/work/', '/thumbnails/') + '.webp'
        : undefined;
      return {
        ...project,
        gallery: discoverSupportingImages(project.slug, project.cover),
        posters,
        thumbnail,
      };
    }

    if (hasPublicWorkDirectory(project.slug)) {
      throw new Error('Remove the public media directory for restricted project ' + project.slug);
    }

    if (!unlocked) {
      return {
        id: project.id,
        slug: project.slug,
        title: 'Private project',
        categories: project.categories,
        cover: privateMedia.preview?.match(/^\/previews\/[a-z0-9_-]+\.(jpe?g|png|webp)$/i)?.[0] ?? '',
        gallery: [],
        posters: {},
        locked: true,
        restricted: true,
      };
    }

    const mediaUrl = (file: string) => '/api/private-work/' + project.slug + '/' + file;
    const cover = mediaUrl(project.cover);
    const still = project.slug === 'starbucks' ? privateMedia.gallery?.[0] : undefined;
    const thumbnail = still ? mediaUrl(still) : undefined;
    return {
      ...project,
      cover,
      thumbnail,
      gallery: (privateMedia.gallery ?? []).map(mediaUrl),
      posters: thumbnail ? { [cover]: thumbnail } : {},
      videoControls: project.videoControls?.map(mediaUrl),
      restricted: true,
    };
  });
}
