import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';

interface GoldPrices {
  [key: string]:
    | {
        sell: number;
        buy: number;
      }
    | number;
}

export async function GET() {
  try {
    const response = await fetch('https://edahabapp.com/', {
      cache: 'no-store',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/137 Safari/537.36',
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

    const toNumber = (value: string): number =>
      Number(value.replace(/,/g, '').trim());

    $('.price-item').each((_, element) => {
      const text = $(element).text().trim();

      // عيارات الذهب
      if (text.includes('عيار')) {
        const karatMatch = text.match(/عيار\s*(\d+)/);

        if (!karatMatch) return;

        const karat = karatMatch[1];

        const numbers = $(element)
          .find('.number-font')
          .map((_, el) => $(el).text().trim())
          .get();

        if (numbers.length >= 2) {
          goldPrices[karat] = {
            sell: toNumber(numbers[0]),
            buy: toNumber(numbers[1]),
          };
        }
      }

      // الجنيه الذهب
      if (text.includes('الجنيه الذهب')) {
        const value = $(element).find('.number-font').first().text().trim();

        goldPrices.coin = toNumber(value);
      }

      // الأوقية
      if (text.includes('الأوقية')) {
        const value = $(element).find('.number-font').first().text().trim();

        goldPrices.ounce = toNumber(value);
      }
    });

    if (Object.keys(goldPrices).length === 0) {
      throw new Error('No gold prices were found.');
    }

    return NextResponse.json(
      {
        success: true,
        status: 'success',

        source: 'https://edahabapp.com',

        updated_at: new Date().toISOString(),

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