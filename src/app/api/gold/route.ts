import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';

export const dynamic = 'force-dynamic';

interface KaratPrice {
  sell: number;
  buy: number;
}

interface GoldPrices {
  [key: string]: KaratPrice | number;
}

const toNumber = (value: string): number => {
  const normalized = value
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/,/g, '')
    .replace(/[^\d.]/g, '')
    .trim();

  if (!normalized) return Number.NaN;
  return Number(normalized);
};

export async function GET() {
  try {
    const response = await fetch('https://edahabapp.com/', {
      cache: 'no-store',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36',
        Accept:
          'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
      },
    });

    if (!response.ok) {
      throw new Error(
        `Failed to fetch source website (${response.status})`
      );
    }

    const html = await response.text();
    const $ = cheerio.load(html);

    const goldPrices: GoldPrices = {};

    // 1. Parse gold karats table inside "جدول الأسعار" (fallback to first table)
    const priceSection = $('section[aria-label="جدول الأسعار"]');
    const goldTable = priceSection.length
      ? priceSection.find('table').first()
      : $('table').first();

    // Detect sell/buy column indexes from table headers (default: sell = 0, buy = 1)
    let sellTdIndex = 0;
    let buyTdIndex = 1;
    const headerCells = goldTable.find('thead th');
    if (headerCells.length >= 3) {
      headerCells.each((idx, th) => {
        const headerText = $(th).text().trim();
        if (idx > 0) {
          if (headerText.includes('بيع')) sellTdIndex = idx - 1;
          if (headerText.includes('شراء')) buyTdIndex = idx - 1;
        }
      });
    }

    goldTable.find('tbody tr').each((_, row) => {
      const label = $(row).find('th').first().text().trim();
      const karatMatch = label.match(/عيار\s*(\d+)/);
      if (!karatMatch) return;

      const karat = karatMatch[1];
      const cells = $(row).find('td');
      if (cells.length < 2) return;

      const sellRaw =
        cells.eq(sellTdIndex).find('.num').first().text().trim() ||
        cells.eq(sellTdIndex).text().trim();
      const buyRaw =
        cells.eq(buyTdIndex).find('.num').first().text().trim() ||
        cells.eq(buyTdIndex).text().trim();

      const sell = toNumber(sellRaw);
      const buy = toNumber(buyRaw);

      if (
        Number.isFinite(sell) &&
        sell > 0 &&
        Number.isFinite(buy) &&
        buy > 0
      ) {
        goldPrices[karat] = { sell, buy };
      }
    });

    // 2. Parse gold coin (الجنيه الذهب) & global ounce (الأوقية) from card summary boxes
    const summaryContainer = priceSection.length ? priceSection : $('body');
    summaryContainer.find('div').each((_, el) => {
      if ($(el).children('div').length > 0) return;
      const numEl = $(el).find('.num').first();
      if (!numEl.length) return;

      const text = $(el).text().trim();
      const val = toNumber(numEl.text().trim());
      if (!Number.isFinite(val) || val <= 0) return;

      if (text.includes('الجنيه الذهب') && goldPrices.coin === undefined) {
        goldPrices.coin = val;
      }

      if (text.includes('الأوقية') && goldPrices.ounce === undefined) {
        goldPrices.ounce = val;
      }
    });

    // 3. Fallback: hero <dl> metrics if coin/ounce weren't found in the card footer
    if (goldPrices.coin === undefined || goldPrices.ounce === undefined) {
      $('dl > div').each((_, el) => {
        const dt = $(el).find('dt').text().trim();
        const ddRaw =
          $(el).find('dd .num').first().text().trim() ||
          $(el).find('dd').text().trim();
        const val = toNumber(ddRaw);

        if (!Number.isFinite(val) || val <= 0) return;

        if (dt.includes('الجنيه الذهب') && goldPrices.coin === undefined) {
          goldPrices.coin = val;
        }
        if (dt.includes('الأوقية') && goldPrices.ounce === undefined) {
          goldPrices.ounce = val;
        }
      });
    }

    if (Object.keys(goldPrices).length === 0) {
      throw new Error('No gold prices were found.');
    }

    const sourceUpdatedAt =
      $('time[datetime*="T"]').first().attr('datetime') ?? null;

    return NextResponse.json(
      {
        success: true,
        status: 'success',
        source: 'https://edahabapp.com',
        updated_at: new Date().toISOString(),
        ...(sourceUpdatedAt ? { source_updated_at: sourceUpdatedAt } : {}),
        currency: 'EGP',
        total_items: Object.keys(goldPrices).length,
        data: goldPrices,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        status: 'error',
        updated_at: new Date().toISOString(),
        error:
          error instanceof Error
            ? error.message
            : 'Unknown Error',
      },
      {
        status: 500,
        headers: {
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  }
}