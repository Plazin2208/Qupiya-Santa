import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

function getSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return null;
  }
  return createClient(url, key);
}

function detectMarketplace(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes('kaspi.kz')) return 'Kaspi';
  if (lower.includes('wildberries.') || lower.includes('wb.ru')) return 'Wildberries';
  if (lower.includes('ozon.')) return 'Ozon';
  return 'Магазин';
}

export async function POST(req: Request) {
  try {
    const { url } = await req.json();
    if (!url || typeof url !== 'string') {
      return NextResponse.json({ error: 'URL required' }, { status: 400 });
    }

    const cleanUrl = url.trim();
    const cacheKey = cleanUrl.slice(0, 250);
    const supabase = getSupabaseClient();

    if (supabase) {
      const { data: cached } = await supabase
        .from('product_cache')
        .select('*')
        .eq('cache_key', cacheKey)
        .maybeSingle();

      if (cached) {
        return NextResponse.json({
          title: cached.title,
          image_url: cached.image_url,
          price_kzt: cached.price_kzt,
          marketplace: cached.marketplace,
        });
      }
    }

    const marketplace = detectMarketplace(cleanUrl);
    let title = '';
    let imageUrl: string | null = null;
    let priceKzt: number | null = null;

    try {
      const response = await fetch(cleanUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept-Language': 'ru-RU,ru;q=0.9,kk;q=0.8',
        },
        signal: AbortSignal.timeout(5000),
      });

      const html = await response.text();

      const ogTitleMatch =
        html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
        html.match(/<title[^>]*>([^<]+)<\/title>/i);
      if (ogTitleMatch?.[1]) {
        title = ogTitleMatch[1]
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&')
          .replace(/\s*[-–|]\s*(купить на Kaspi\.kz|Wildberries|OZON).*$/i, '')
          .trim();
      }

      const ogImageMatch = html.match(
        /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i
      );
      if (ogImageMatch?.[1]) {
        imageUrl = ogImageMatch[1];
      }

      const priceMatch =
        html.match(/<meta[^>]+property=["']product:price:amount["'][^>]+content=["'](\d+)["']/i) ||
        html.match(/"price"\s*:\s*(\d{3,7})/);
      if (priceMatch?.[1]) {
        priceKzt = parseInt(priceMatch[1], 10);
      }
    } catch {
      // Fallback to URL slug
    }

    if (!title) {
      try {
        const u = new URL(cleanUrl);
        const slug = u.pathname
          .split('/')
          .filter(Boolean)
          .find((seg) => seg.length > 5 && !/^\d+$/.test(seg));
        title = slug
          ? decodeURIComponent(slug).replace(/[-_]+/g, ' ').trim()
          : `Товар с ${marketplace}`;
      } catch {
        title = `Товар с ${marketplace}`;
      }
    }

    if (supabase) {
      await supabase.from('product_cache').upsert({
        cache_key: cacheKey,
        marketplace,
        title,
        image_url: imageUrl,
        price_kzt: priceKzt,
      });
    }

    return NextResponse.json({
      title,
      image_url: imageUrl,
      price_kzt: priceKzt,
      marketplace,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}