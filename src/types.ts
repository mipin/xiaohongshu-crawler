export interface Product {
  brand: string;
  name: string;
  source: 'text' | 'image';
}

export interface Post {
  id: string;
  keyword: string;
  title: string;
  fullText: string;
  caption: string;
  likes: string;
  comments: string;
  authorName: string;
  authorId: string;
  authorFollowers: string;
  thumbnailUrl: string;
  postImageUrls: string[];
  postUrl: string;
  tags: string[];
  products: Product[];
  crawledAt: string;
}
