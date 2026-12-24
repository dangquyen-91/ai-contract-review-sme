import { Types } from 'mongoose';
import { AppError } from '../../errors/AppError';
import { LegalKnowledgeChunkModel } from '../../models/legalKnowledgeChunk.model';
import { LegalSourceModel } from '../../models/legalSource.model';

interface StoredChunk {
  order: number;
  chunkText: string;
  articleRef?: string | null;
  articleNumber?: number | null;
  articleKey?: string | null;
  articleTitle?: string | null;
  clauseFrom?: number | null;
  clauseTo?: number | null;
  hierarchy?: { level: string; number: string; title?: string | null }[] | null;
  embeddingModel?: string | null;
  embedded: boolean;
}

export async function listLegalSourceText(legalSourceId: string) {
  const source = await LegalSourceModel.findById(legalSourceId)
    .select('code title citationLabel documentNumber status textKind coverage ingestion')
    .lean();
  if (!source) throw AppError.notFound('Không tìm thấy văn bản pháp luật.');
  const chunks = await LegalKnowledgeChunkModel.aggregate<StoredChunk>([
    { $match: { legalSourceId: new Types.ObjectId(legalSourceId) } },
    { $sort: { order: 1 } },
    {
      $project: {
        _id: 0,
        order: 1,
        chunkText: 1,
        articleRef: 1,
        articleNumber: 1,
        articleKey: 1,
        articleTitle: 1,
        clauseFrom: 1,
        clauseTo: 1,
        hierarchy: 1,
        embeddingModel: 1,
        embedded: { $gt: [{ $size: { $ifNull: ['$embedding', []] } }, 0] },
      },
    },
  ]);
  return {
    source: {
      _id: String(source._id),
      code: source.code ?? null,
      title: source.title,
      citationLabel: source.citationLabel ?? null,
      documentNumber: source.documentNumber ?? null,
      status: source.status ?? null,
      textKind: source.textKind ?? null,
      coverage: source.coverage ?? null,
      ingestion: source.ingestion
        ? {
            status: source.ingestion.status,
            totalChunks: source.ingestion.totalChunks,
            embeddedChunks: source.ingestion.embeddedChunks,
          }
        : null,
    },
    chunks: chunks.map((chunk) => ({
      order: chunk.order,
      text: chunk.chunkText,
      articleRef: chunk.articleRef ?? null,
      articleNumber: chunk.articleNumber ?? null,
      articleKey: chunk.articleKey ?? null,
      articleTitle: chunk.articleTitle ?? null,
      clauseFrom: chunk.clauseFrom ?? null,
      clauseTo: chunk.clauseTo ?? null,
      hierarchy: (chunk.hierarchy ?? []).map((heading) => ({
        level: heading.level,
        number: heading.number,
        title: heading.title ?? null,
      })),
      embedded: chunk.embedded,
      embeddingModel: chunk.embeddingModel ?? null,
    })),
  };
}
