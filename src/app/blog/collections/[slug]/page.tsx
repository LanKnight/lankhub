import type { Metadata } from "next"
import { ViewTransition } from "react"
import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import ArticleCard from "@/components/blog/ArticleCard"
import Pagination from "@/components/blog/Pagination"
import BackLink from "@/components/ui/BackLink"
import { formatDate } from "@/lib/utils"

interface Props {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ page?: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const collection = await prisma.collection.findUnique({ where: { slug } })

  if (!collection) {
    return { title: "合集不存在 - lankHub" }
  }

  return {
    title: `${collection.name} - lankHub`,
    description: collection.description || `浏览合集"${collection.name}"中的所有文章`,
  }
}

export default async function CollectionDetailPage({ params, searchParams }: Props) {
  const { slug } = await params
  const { page: pageStr } = await searchParams
  const page = parseInt(pageStr || "1")
  const limit = 10
  const skip = (page - 1) * limit

  const collection = await prisma.collection.findUnique({
    where: { slug },
  })

  if (!collection) {
    notFound()
  }

  const [articles, total] = await Promise.all([
    prisma.article.findMany({
      where: {
        collectionId: collection.id,
        published: true,
      },
      orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
      skip,
      take: limit,
      select: {
        id: true,
        title: true,
        slug: true,
        summary: true,
        coverImage: true,
        pinned: true,
        viewCount: true,
        createdAt: true,
        editedAt: true,
        author: {
          select: { id: true, name: true, avatar: true },
        },
      },
    }),
    prisma.article.count({
      where: {
        collectionId: collection.id,
        published: true,
      },
    }),
  ])

  const totalPages = Math.ceil(total / limit)

  return (
    <ViewTransition enter="auto" exit="auto" default="none">
      <div className="max-w-4xl mx-auto px-4 py-16">
        <BackLink fallbackHref="/blog/collections" className="mb-8" />

        <div className="mb-10">
          {/* 合集封面横幅（可选）：固定 h-44 会随容器变宽而变得极扁（max-w-4xl 下约 5.1:1），
              改成与文章封面一致的 2.35:1。 */}
          {collection.coverImage && (
            <div className="relative aspect-[47/20] rounded-2xl overflow-hidden bg-gray-100 mb-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={collection.coverImage}
                alt={collection.name}
                className="w-full h-full object-cover"
              />
            </div>
          )}
          <h1 className="text-3xl font-bold text-gray-900">{collection.name}</h1>
          {collection.description && (
            <p className="text-gray-500 mt-2">{collection.description}</p>
          )}
          <p className="text-sm text-gray-400 mt-1">共 {total} 篇文章</p>
        </div>

        {articles.length === 0 ? (
          <div className="text-center py-16 text-gray-400">
            <p className="text-lg">该合集中暂无文章</p>
          </div>
        ) : (
          <>
            <div className="space-y-6">
              {articles.map((article, index) => (
                <ArticleCard
                  key={article.id}
                  title={article.title}
                  slug={article.slug}
                  summary={article.summary}
                  coverImage={article.coverImage}
                  viewCount={article.viewCount}
                  createdAt={formatDate(article.editedAt ?? article.createdAt)}
                  pinned={article.pinned}
                  author={article.author}
                  index={index}
                />
              ))}
            </div>
            <div className="mt-10">
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                baseUrl={`/blog/collections/${slug}`}
              />
            </div>
          </>
        )}
      </div>
    </ViewTransition>
  )
}
