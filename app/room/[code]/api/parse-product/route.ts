import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function getSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

function extractUrlAndHint(rawInput: string): { url: string | null; hintTitle: string } {
  const trimmed = rawInput.trim();
  const urlMatch = trimmed.match(/https?:\/\/[^\s<>)"']+/i);
  const url = urlMatch ? urlMatch[0].replace(/[.,!?;:]+$/, '') : null;

  let hintTitle = '';
  if (url) {
    const withoutUrl = trimmed
      .replace(url, '')
      .replace(/^(посмотри,?\s*какой\s*товар\s*на\s*(kaspi\.kz|wildberries\.kz|ozon\.kz)\s*:?|смотри\s*что\s*нашёл\s*на\s*\S+\s*:?)/i, '')
      .trim();
    const lines = withoutUrl
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 2 && !/^https?:\/\//i.test(l));
    if (lines.length > 0) {
      hintTitle = lines[0].slice(0, 120);
    }
  }

  return { url, hintTitle };
}

function detectMarketplace(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes('kaspi.kz')) return 'Kaspi.kz';
  if (lower.includes('wildberries.kz') || lower.includes('wildberries.ru') || lower.includes('wb.ru')) {
    return 'Wildberries.kz';
  }
  if (lower.includes('ozon.kz') || lower.includes('ozon.ru')) return 'Ozon.kz';
  return 'Магазин';
}

function extractWbNmId(url: string): string | null {
  const catalogMatch = url.match(/\/catalog\/(\d+)\/detail\.aspx/i);
  if (catalogMatch?.[1]) return catalogMatch[1];
  const anyDigits = url.match(/catalog\/(\d+)/i) || url.match(/[?&]nm=(\d+)/i);
  return anyDigits?.[1] || null;
}

async function tryFetchWildberriesKz(nmId: string): Promise<{
  title?: string;
  priceKzt?: number | null;
  imageUrl?: string | null;
}> {
  try {
    // Казахстанский регион /dest для карточек WB в KZT
    const cardUrl = `https://card.wb.ru/cards/v2/detail?appType=1&curr=kzt&dest=-5803306&spp=30&nm=${nmId}`;
    const res = await fetch(cardUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4500),
    });

    if (!res.ok) return {};
    const data = await res.json();
    const product = data?.data?.products?.[0];
    if (!product) return {};

    const name = typeof product.name === 'string' ? product.name.trim() : '';
    const brand = typeof product.brand === 'string' ? product.brand.trim() : '';
    const title = brand && name && !name.toLowerCase().includes(brand.toLowerCase())
      ? `${brand} — ${name}`
      : name || brand || undefined;

    const rawPrice =
      product?.sizes?.[0]?.price?.product ??
      product?.sizes?.[0]?.price?.total ??
      product?.salePriceU ??
      product?.priceU ??
      null;

    // В v2/detail цена в KZT приходит в копейках/тиынах или целых тенге в зависимости от поля
    let priceKzt: number | null = null;
    if (typeof rawPrice === 'number' && rawPrice > 0) {
      priceKzt = rawPrice > 1000000 ? Math.round(rawPrice / 100) : Math.round(rawPrice);
    }

    const vol = Math.floor(Number(nmId) / 100000);
    const part = Math.floor(Number(nmId) / 1000);
    const imageUrl = `https://basket-12.wbbasket.ru/vol${vol}/part${part}/${nmId}/images/big/1.webp`;

    return { title, priceKzt, imageUrl };
  } catch {
    return {};
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rawInput = typeof body?.input === 'string' ? body.input : body?.url;
    if (!rawInput || typeof rawInput !== 'string') {
      return NextResponse.json({ error: 'Input or URL required' }, { status: 400 });
    }

    const { url, hintTitle } = extractUrlAndHint(rawInput);
    if (!url) {
      return NextResponse.json({
        title: hintTitle || rawInput.trim().slice(0, 120),
        image_url: null,
        price_kzt: null,
        marketplace: 'Идея',
        parsed: false,
      });
    }

    const marketplace = detectMarketplace(url);
    const wbId = marketplace === 'Wildberries.kz' ? extractWbNmId(url) : null;
    const cacheKey = wbId ? `wb_kz_${wbId}` : url.slice(0, 250);

    const supabase = getSupabaseClient();
    if (supabase) {
      const { data: cached } = await supabase
        .from('product_cache')
        .select('*')
        .eq('cache_key', cacheKey)
        .maybeSingle();

      if (cached?.fetched_at) {
        const age = Date.now() - new Date(cached.fetched_at).getTime();
        if (age < CACHE_TTL_MS && cached.title) {
          return NextResponse.json({
            title: cached.title,
            image_url: cached.image_url,
            price_kzt: cached.price_kzt,
            marketplace: cached.marketplace || marketplace,
            clean_url: url,
            cached: true,
            parsed: true,
          });
        }
      }
    }

    let title = hintTitle || '';
    let imageUrl: string | null = null;
    let priceKzt: number | null = null;
    let parsed = false;

    if (wbId) {
      const wbData = await tryFetchWildberriesKz(wbId);
      if (wbData.title) {
        title = wbData.title;
        parsed = true;
      }
      if (wbData.imageUrl) imageUrl = wbData.imageUrl;
      if (typeof wbData.priceKzt === 'number') priceKzt = wbData.priceKzt;
    }

    if (!parsed || !priceKzt) {
      try {
        const response = await fetch(url, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept-Language': 'ru-RU,ru;q=0.9,kk;q=0.8',
          },
          signal: AbortSignal.timeout(4500),
        });

        if (response.ok) {
          const html = await response.text();
          const ogTitleMatch =
            html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
            html.match(/<title[^>]*>([^<]+)<\/title>/i);

          if (ogTitleMatch?.[1]) {
            const cleaned = ogTitleMatch[1]
              .replace(/&quot;/g, '"')
              .replace(/&amp;/g, '&')
              .replace(/\s*[-–|]\s*(купить на Kaspi\.kz|Wildberries|OZON).*$/i, '')
              .trim();
            if (cleaned && !/доступ ограничен|captcha|bot/i.test(cleaned)) {
              title = cleaned;
              parsed = true;
            }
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
          if (priceMatch?.[1] && !priceKzt) {
            priceKzt = parseInt(priceMatch[1], 10);
          }
        }
      } catch {
        // Маркетплейс закрыл доступ — используем мягкий fallback без ошибки 500
      }
    }

    if (!title) {
      try {
        const u = new URL(url);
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

    if (supabase && parsed) {
      await supabase.from('product_cache').upsert({
        cache_key: cacheKey,
        marketplace,
        title,
        image_url: imageUrl,
        price_kzt: priceKzt,
        fetched_at: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      title,
      image_url: imageUrl,
      price_kzt: priceKzt,
      marketplace,
      clean_url: url,
      cached: false,
      parsed,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}