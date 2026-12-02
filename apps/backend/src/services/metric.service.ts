import { db } from '../config/database.js';
import { sql } from 'drizzle-orm';
import { tickets, customers, issueCategories } from '../database/drizzle/schema.js';
import { env } from '../config/environment.js';
import { inMemoryCache } from '../utils/cache.js';

export function getTotalSecondsInMonth(year: number, month: number): number {
  // month: 1 = January, 12 = December
  const daysInMonth = new Date(year, month, 0).getDate();
  return daysInMonth * 24 * 60 * 60;
}

export function getTotalMinutesInMonth(year: number, month: number): number {
  // month: 1 = January, 12 = December
  const daysInMonth = new Date(year, month, 0).getDate();
  return daysInMonth * 24 * 60;
}

export function getTotalHoursInMonth(year: number, month: number): number {
  // month: 1 = January, 12 = December
  const daysInMonth = new Date(year, month, 0).getDate();
  return daysInMonth * 24;
}

async function fetchCustomerConnectionsCountFromCrm(customerName: string): Promise<number> {
  if (!customerName) return 1;
  try {
    const searchName = customerName.trim().toUpperCase().replace(/\(/g, "\\(").replace(/\)/g, "\\)");
    const searchUrl = `${env.crmNewApiUrl}?search=${encodeURIComponent(searchName)}`;
    const res = await fetch(searchUrl, {
      headers: { 'x-api-key': env.crmApiKey }
    });
    if (!res.ok) {
      console.warn(`[CRM] Connection count fetch non-ok response: ${res.statusText}`);
      return 1;
    }
    const data = await res.json();
    if (data.success && Array.isArray(data.connections)) {
      return data.connections.length > 0 ? data.connections.length : 1;
    }
    if (Array.isArray(data.connections)) {
      return data.connections.length > 0 ? data.connections.length : 1;
    }
    if (Array.isArray(data)) {
      return data.length > 0 ? data.length : 1;
    }
    if (typeof data.count === 'number' && data.count > 0) {
      return data.count;
    }
    return 1;
  } catch (err) {
    console.error('[MetricService] Failed to fetch connections count from CRM:', err);
    return 1;
  }
}

export class MetricService {
  static async getCustomerMetrics(userId: string, circuitId: string | null, totalCircuits?: number) {
    const parsedUserId = parseInt(userId, 10);
    
    // Fetch all tickets for the user
    let query = sql`
      SELECT 
        t.id, 
        t.ticket_no, 
        t.status, 
        t.created_at, 
        t.resolved_at, 
        t.circuit_description,
        ic.name as category_name
      FROM tickets t
      JOIN customers c ON c.id = t.customer_id
      LEFT JOIN issue_categories ic ON ic.id = t.primary_issue_category_id
      WHERE c.user_id = ${parsedUserId}
    `;

    if (circuitId && circuitId !== 'ALL') {
      query = sql`${query} AND t.circuit_description = ${circuitId}`;
    }

    // If totalCircuits is omitted, query CRM for connection count as fallback (legacy USER only)
    if (!totalCircuits || totalCircuits <= 0) {
      const userRes = await db.execute(sql`SELECT name, role FROM users WHERE id = ${parsedUserId}`);
      const userRow = userRes.rows[0] as { name?: string; role?: string } | undefined;
      if (userRow?.role === 'END_USER') {
        totalCircuits = 1;
      } else if (userRow?.name) {
        totalCircuits = await fetchCustomerConnectionsCountFromCrm(userRow.name);
      }
    }

    const result = await db.execute(query);
    return this.processMetrics(result.rows as any[], totalCircuits, circuitId);
  }

  static async getCustomerMetricsByCustomerId(customerRowId: number, circuitId: string | null, totalCircuits?: number) {
    let query = sql`
      SELECT 
        t.id, 
        t.ticket_no, 
        t.status, 
        t.created_at, 
        t.resolved_at, 
        t.circuit_description,
        ic.name as category_name
      FROM tickets t
      JOIN customers c ON c.id = t.customer_id
      LEFT JOIN issue_categories ic ON ic.id = t.primary_issue_category_id
      WHERE c.id = ${customerRowId}
    `;

    if (circuitId && circuitId !== 'ALL') {
      query = sql`${query} AND t.circuit_description = ${circuitId}`;
    }

    // If totalCircuits is omitted, query CRM for connection count as fallback
    if (!totalCircuits || totalCircuits <= 0) {
      const userRes = await db.execute(sql`SELECT u.name FROM customers c JOIN users u ON u.id = c.user_id WHERE c.id = ${customerRowId}`);
      const userName = userRes.rows[0]?.name as string | undefined;
      if (userName) {
        totalCircuits = await fetchCustomerConnectionsCountFromCrm(userName);
      }
    }

    const result = await db.execute(query);
    return this.processMetrics(result.rows as any[], totalCircuits, circuitId);
  }

  private static processMetrics(ticketsData: any[], totalCircuits?: number, circuitId?: string | null) {

    // Determine start date from tickets or fallback to 6 months ago
    let startDate = new Date();
    startDate.setMonth(startDate.getMonth() - 5); // Default to 6 months (including current)

    if (ticketsData.length > 0) {
      // Find the absolute minimum created_at date
      let minTimestamp = Number.MAX_SAFE_INTEGER;
      for (const t of ticketsData) {
        const ts = new Date(t.created_at).getTime();
        if (ts < minTimestamp) minTimestamp = ts;
      }
      startDate = new Date(minTimestamp);
    }

    const now = new Date();
    let monthDiff = (now.getFullYear() - startDate.getFullYear()) * 12 + (now.getMonth() - startDate.getMonth());

    // Safeguards
    if (monthDiff < 2) monthDiff = 2; // Minimum 3 months (current + 2 previous)
    if (monthDiff > 23) monthDiff = 23; // Maximum 24 months (current + 23 previous)

    // Build dynamic timeline array
    const timelineMonths: { year: number; month: number; label: string }[] = [];
    for (let i = monthDiff; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      timelineMonths.push({
        year: d.getFullYear(),
        month: d.getMonth() + 1, // 1-12
        label: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
      });
    }

    // Initialize data structures
    const monthlyUptimeTrend = timelineMonths.map(m => ({ name: m.label, uptime: 100 }));
    const totalFaultsByMonth = timelineMonths.map(m => ({ name: m.label, count: 0 }));
    const repeatFaultComparison = timelineMonths.map(m => ({ 
      name: m.label, 
      "Link Down": 0, 
      "Packet Drops": 0, 
      "Latency Very High": 0, 
      "Link Fluctuating": 0 
    }));
    const faultSeverity = timelineMonths.map(m => ({ name: m.label, Critical: 0, Medium: 0, Low: 0 }));
    const mttrTrend = timelineMonths.map(m => ({ name: m.label, mttr: 0 }));
    
    const faultCategoryDistributionMap = new Map<string, number>();

    // Helper for severity
    const getSeverity = (categoryName: string) => {
      const cat = (categoryName || '').toLowerCase();
      if (cat.includes('link down') || cat.includes('packet drops') || cat.includes('latency very high') || cat.includes('link fluctuating')) return 'Critical';
      if (cat.includes('bgp issue') || cat.includes('bts access') || cat.includes('slow browsing')) return 'Medium';
      return 'Low'; // Hardware configuration, IP Related, Others, Website Related Issue
    };

    // Process tickets
    // For uptime and MTTR, we need to accumulate downtime and MTTR per month
    const downtimePerMonth = new Map<string, number>();
    const resolveTimePerMonth = new Map<string, { totalHours: number, count: number }>();

    const circuitMonthCategoryCounts = new Map<string, any>();

    for (const row of ticketsData) {
      const createdDate = new Date(row.created_at as string);
      const resolvedDate = row.resolved_at ? new Date(row.resolved_at as string) : new Date(); // Use now if not resolved
      const categoryName = (row.category_name as string) || 'Others';
      const catLower = categoryName.toLowerCase();

      // Find which month this ticket falls into (based on created_at)
      const ticketYear = createdDate.getFullYear();
      const ticketMonth = createdDate.getMonth() + 1;
      const monthLabel = createdDate.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });

      // Total Faults By Month
      const tfbm = totalFaultsByMonth.find(m => m.name === monthLabel);
      if (tfbm) tfbm.count += 1;

      // Group tickets by circuit and month for Repeat Faults
      const circuitDesc = row.circuit_description;
      if (circuitDesc) {
        const mapKey = `${monthLabel}|${circuitDesc}`;
        if (!circuitMonthCategoryCounts.has(mapKey)) {
          circuitMonthCategoryCounts.set(mapKey, {
            "Link Down": 0, 
            "Packet Drops": 0, 
            "Latency Very High": 0, 
            "Link Fluctuating": 0 
          });
        }
        const counts = circuitMonthCategoryCounts.get(mapKey);
        if (catLower.includes('link down')) counts['Link Down'] += 1;
        else if (catLower.includes('packet drops')) counts['Packet Drops'] += 1;
        else if (catLower.includes('latency very high')) counts['Latency Very High'] += 1;
        else if (catLower.includes('link fluctuating')) counts['Link Fluctuating'] += 1;
      }

      // Fault Category Distribution
      faultCategoryDistributionMap.set(categoryName, (faultCategoryDistributionMap.get(categoryName) || 0) + 1);

      // Fault Severity
      const fs = faultSeverity.find(m => m.name === monthLabel);
      if (fs) {
        fs[getSeverity(categoryName)] += 1;
      }

      // Link Down specific calculations
      if (catLower.includes('link down')) {
        // Calculate downtime in minutes
        const downtimeMinutes = (resolvedDate.getTime() - createdDate.getTime()) / (1000 * 60);
        downtimePerMonth.set(monthLabel, (downtimePerMonth.get(monthLabel) || 0) + Math.max(0, downtimeMinutes));

        // Calculate MTTR in hours (only for resolved tickets to be accurate, but user asked to include ongoing?)
        // Let's include ongoing using `now` or only resolved. Standard MTTR uses resolved tickets.
        if (row.resolved_at) {
          const resolveHours = (resolvedDate.getTime() - createdDate.getTime()) / (1000 * 60 * 60);
          const current = resolveTimePerMonth.get(monthLabel) || { totalHours: 0, count: 0 };
          current.totalHours += Math.max(0, resolveHours);
          current.count += 1;
          resolveTimePerMonth.set(monthLabel, current);
        }
      }
    }

    // Calculate repeat faults: if count > 1, add total count to repeat faults
    for (const [key, counts] of circuitMonthCategoryCounts.entries()) {
      const [monthLabel] = key.split('|');
      const rfc = repeatFaultComparison.find(m => m.name === monthLabel);
      if (rfc) {
        if (counts['Link Down'] > 1) rfc['Link Down'] += counts['Link Down'];
        if (counts['Packet Drops'] > 1) rfc['Packet Drops'] += counts['Packet Drops'];
        if (counts['Latency Very High'] > 1) rfc['Latency Very High'] += counts['Latency Very High'];
        if (counts['Link Fluctuating'] > 1) rfc['Link Fluctuating'] += counts['Link Fluctuating'];
      }
    }

    // Determine effective circuits count for availability calculation
    let effectiveCircuits = 1;
    if (!circuitId || circuitId === 'ALL') {
      effectiveCircuits = totalCircuits && totalCircuits > 0 ? totalCircuits : 1;
    } else {
      effectiveCircuits = 1;
    }

    // Finalize Uptime and MTTR calculations
    for (let i = 0; i < timelineMonths.length; i++) {
      const monthData = timelineMonths[i];
      const monthLabel = monthData.label;

      // Uptime = (Total Available - Downtime) / Total Available * 100
      const totalMinutes = getTotalMinutesInMonth(monthData.year, monthData.month);
      const downtimeMinutes = downtimePerMonth.get(monthLabel) || 0;
      
      const totalPossibleMinutes = totalMinutes * effectiveCircuits;
      let uptime = ((totalPossibleMinutes - downtimeMinutes) / totalPossibleMinutes) * 100;
      
      if (uptime < 0) uptime = 0; // Cap at 0%
      monthlyUptimeTrend[i].uptime = parseFloat(uptime.toFixed(2));

      // MTTR = Total Hours / Count
      const mttrData = resolveTimePerMonth.get(monthLabel);
      if (mttrData && mttrData.count > 0) {
        mttrTrend[i].mttr = parseFloat((mttrData.totalHours / mttrData.count).toFixed(2));
      } else {
        mttrTrend[i].mttr = 0;
      }
    }

    // Convert map to array for donut chart
    const faultCategoryDistribution = Array.from(faultCategoryDistributionMap.entries()).map(([name, value]) => ({ name, value }));

    // Calculate Executive KPI Highlight Cards data (MoM comparisons)
    const currentMonthIdx = timelineMonths.length - 1;
    const prevMonthIdx = timelineMonths.length - 2;

    const currUptime = monthlyUptimeTrend[currentMonthIdx]?.uptime ?? 100;
    const prevUptime = prevMonthIdx >= 0 ? (monthlyUptimeTrend[prevMonthIdx]?.uptime ?? 99.94) : 99.94;
    let uptimeDelta = parseFloat((currUptime - prevUptime).toFixed(2));

    const currMTTR = mttrTrend[currentMonthIdx]?.mttr ?? 0;
    const prevMTTR = prevMonthIdx >= 0 ? (mttrTrend[prevMonthIdx]?.mttr ?? 0) : 0;
    let mttrReductionPct = 0;
    if (prevMTTR > 0) {
      mttrReductionPct = Math.round(((prevMTTR - currMTTR) / prevMTTR) * 100);
    } else if (prevMTTR === 0 && currMTTR > 0) {
      mttrReductionPct = -100; // Represent infinite increase as -100%
    }

    const currentFaultSeverity = faultSeverity[currentMonthIdx];
    const coreOutageCount = currentFaultSeverity?.Critical ?? 0;

    const currRepeatObj = repeatFaultComparison[currentMonthIdx];
    const prevRepeatObj = prevMonthIdx >= 0 ? repeatFaultComparison[prevMonthIdx] : null;
    const currRepeatTotal = currRepeatObj ? (currRepeatObj['Link Down'] + currRepeatObj['Packet Drops'] + currRepeatObj['Latency Very High'] + currRepeatObj['Link Fluctuating']) : 0;
    const prevRepeatTotal = prevRepeatObj ? (prevRepeatObj['Link Down'] + prevRepeatObj['Packet Drops'] + prevRepeatObj['Latency Very High'] + prevRepeatObj['Link Fluctuating']) : 0;
    
    let repeatFaultReductionPct = 0;
    if (prevRepeatTotal > 0) {
      repeatFaultReductionPct = Math.round(((prevRepeatTotal - currRepeatTotal) / prevRepeatTotal) * 100);
    } else if (prevRepeatTotal === 0 && currRepeatTotal > 0) {
      repeatFaultReductionPct = -100; // Represent infinite increase as -100%
    }

    // 1. Uptime Dynamic Attributes
    let uptimeStatus = 'neutral';
    let uptimeTheme = 'cyan';
    let uptimeIcon = 'trending_flat';
    let uptimeText = `Uptime stable at ${currUptime}%`;
    let uptimeBadge = `${uptimeDelta >= 0 ? '+' : ''}${uptimeDelta.toFixed(2)}% MoM`;

    if (uptimeDelta > 0) {
      uptimeStatus = 'positive';
      uptimeTheme = 'emerald';
      uptimeIcon = 'trending_up';
      uptimeText = `Uptime improved by ${uptimeDelta.toFixed(2)}%`;
      uptimeBadge = `+${uptimeDelta.toFixed(2)}% MoM`;
    } else if (uptimeDelta < 0) {
      uptimeStatus = 'negative';
      uptimeTheme = 'rose';
      uptimeIcon = 'trending_down';
      uptimeText = `Uptime reduced by ${Math.abs(uptimeDelta).toFixed(2)}%`;
      uptimeBadge = `${uptimeDelta.toFixed(2)}% MoM`;
    }

    // 2. MTTR Dynamic Attributes
    let mttrStatus = 'positive';
    let mttrTheme = 'indigo';
    let mttrIcon = 'timer';
    let mttrText = `MTTR reduced by ${Math.abs(mttrReductionPct)}%`;
    let mttrBadge = `${Math.abs(mttrReductionPct)}% Faster`;

    if (mttrReductionPct < 0) {
      mttrStatus = 'negative';
      mttrTheme = 'rose';
      mttrIcon = 'hourglass_bottom';
      mttrText = `MTTR increased by ${Math.abs(mttrReductionPct)}%`;
      mttrBadge = `${Math.abs(mttrReductionPct)}% Slower`;
    } else if (mttrReductionPct === 0) {
      mttrStatus = 'neutral';
      mttrTheme = 'slate';
      mttrIcon = 'timer';
      if (prevMTTR === 0 && currMTTR === 0) {
        mttrText = `No incidents`;
        mttrBadge = `N/A`;
      } else {
        mttrText = `MTTR unchanged`;
        mttrBadge = `Stable MTTR`;
      }
    }

    // 3. Zero Core Outage Dynamic Attributes
    const coreStatus = coreOutageCount === 0 ? 'positive' : 'negative';
    const coreTheme = coreOutageCount === 0 ? 'cyan' : 'rose';
    const coreIcon = coreOutageCount === 0 ? 'verified_user' : 'warning';
    const coreText = coreOutageCount === 0 ? 'Zero Core Outage' : `${coreOutageCount} Core Outage(s)`;
    const coreBadge = coreOutageCount === 0 ? '100% Reliable' : `${coreOutageCount} Critical`;

    // 4. Repeat Fault Reduction Dynamic Attributes
    let repeatStatus = 'positive';
    let repeatTheme = 'amber';
    let repeatIcon = 'published_with_changes';
    let repeatText = `Repeat Fault reduced by ${Math.abs(repeatFaultReductionPct)}%`;
    let repeatBadge = `${Math.abs(repeatFaultReductionPct)}% Drop`;

    if (repeatFaultReductionPct < 0) {
      repeatStatus = 'negative';
      repeatTheme = 'rose';
      repeatIcon = 'sync_problem';
      repeatText = `Repeat Fault increased by ${Math.abs(repeatFaultReductionPct)}%`;
      repeatBadge = `${Math.abs(repeatFaultReductionPct)}% Rise`;
    } else if (repeatFaultReductionPct === 0) {
      repeatStatus = 'neutral';
      repeatTheme = 'slate';
      repeatIcon = 'check_circle';
      if (prevRepeatTotal === 0 && currRepeatTotal === 0) {
        repeatText = `No repeat faults`;
        repeatBadge = `N/A`;
      } else {
        repeatText = `Repeat Faults stable`;
        repeatBadge = `0% Change`;
      }
    }

    const kpiHighlights = {
      uptimeDelta: {
        value: uptimeDelta >= 0 ? `+${uptimeDelta}%` : `${uptimeDelta}%`,
        numValue: uptimeDelta,
        currentUptime: currUptime,
        prevUptime,
        status: uptimeStatus,
        theme: uptimeTheme,
        icon: uptimeIcon,
        label: "Uptime Availability",
        badge: uptimeBadge,
        displayText: uptimeText,
        description: `Current availability at ${currUptime}%`
      },
      mttrReduction: {
        value: `${Math.abs(mttrReductionPct)}%`,
        numValue: mttrReductionPct,
        currentHours: currMTTR,
        status: mttrStatus,
        theme: mttrTheme,
        icon: mttrIcon,
        label: "MTTR Resolution",
        badge: mttrBadge,
        displayText: mttrText,
        description: currMTTR > 0 ? `Average resolution time: ${currMTTR} hrs` : "Fast incident resolution standard"
      },
      zeroCoreOutage: {
        count: coreOutageCount,
        isZero: coreOutageCount === 0,
        status: coreStatus,
        theme: coreTheme,
        icon: coreIcon,
        label: "Core Infrastructure",
        badge: coreBadge,
        displayText: coreText,
        description: coreOutageCount === 0 ? "0 critical backbone incidents recorded" : "Active monitoring in progress"
      },
      repeatFaultReduction: {
        value: `${Math.abs(repeatFaultReductionPct)}%`,
        numValue: repeatFaultReductionPct,
        status: repeatStatus,
        theme: repeatTheme,
        icon: repeatIcon,
        label: "Repeat Faults",
        badge: repeatBadge,
        displayText: repeatText,
        description: "Recurring issue occurrences monitored"
      }
    };

    return {
      kpiHighlights,
      monthlyUptimeTrend,
      totalFaultsByMonth,
      repeatFaultComparison,
      faultCategoryDistribution,
      mttrTrend,
      faultSeverity
    };
  }

  static async getAdminDristhiMetrics(timeWindow: string) {
    const cacheKey = `admin_dristhi_metrics_${timeWindow}`;
    const cachedData = inMemoryCache.get<any>(cacheKey);
    if (cachedData) {
      return cachedData;
    }

    const [yearStr, monthStr] = timeWindow.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);

    let timeFilter = sql`WHERE t.created_at >= '2026-07-26 00:00:00'`;
    let andTimeFilter = sql`AND t.created_at >= '2026-07-26 00:00:00'`;

    if (year && month) {
      timeFilter = sql`WHERE t.created_at >= '2026-07-26 00:00:00' AND EXTRACT(YEAR FROM t.created_at) = ${year} AND EXTRACT(MONTH FROM t.created_at) = ${month}`;
      andTimeFilter = sql`AND t.created_at >= '2026-07-26 00:00:00' AND EXTRACT(YEAR FROM t.created_at) = ${year} AND EXTRACT(MONTH FROM t.created_at) = ${month}`;
    }

    // 1. Top 10 Customers with Highest Number of Faults
    const topFaultsCustomers = await db.execute(sql`
      SELECT 
        u.name as customer_name, 
        c.id as customer_id, 
        COUNT(t.id) as fault_count 
      FROM tickets t 
      JOIN customers c ON c.id = t.customer_id 
      JOIN users u ON u.id = c.user_id 
      ${timeFilter}
      GROUP BY c.id, u.name 
      ORDER BY fault_count DESC 
      LIMIT 10
    `);

    // 2. Top 10 Customers with Highest % of Downtime
    const topDowntimeCustomers = await db.execute(sql`
      SELECT 
        u.name as customer_name, 
        c.id as customer_id, 
        SUM(EXTRACT(EPOCH FROM (COALESCE(t.resolved_at, NOW()) - t.created_at))) / 3600.0 as total_downtime_hours,
        COUNT(DISTINCT t.circuit_description) as active_links
      FROM tickets t 
      JOIN customers c ON c.id = t.customer_id 
      JOIN users u ON u.id = c.user_id 
      JOIN issue_categories ic ON t.primary_issue_category_id = ic.id
      WHERE ic.name ILIKE '%link down%'
      ${andTimeFilter}
      GROUP BY c.id, u.name 
      ORDER BY (SUM(EXTRACT(EPOCH FROM (COALESCE(t.resolved_at, NOW()) - t.created_at))) / 3600.0 / NULLIF(COUNT(DISTINCT t.circuit_description), 0)) DESC 
      LIMIT 10
    `);

    // 3. Top 10 Links with Highest Repeat Faults
    const topRepeatFaultLinks = await db.execute(sql`
      SELECT 
        t.circuit_description as link_id, 
        COUNT(t.id) as fault_count 
      FROM tickets t 
      JOIN issue_categories ic ON t.primary_issue_category_id = ic.id
      WHERE t.circuit_description IS NOT NULL 
      AND (ic.name ILIKE '%link down%' OR ic.name ILIKE '%packet drops%' OR ic.name ILIKE '%latency%')
      ${andTimeFilter}
      GROUP BY t.circuit_description 
      HAVING COUNT(t.id) > 1 
      ORDER BY fault_count DESC 
      LIMIT 10
    `);

    // 4. Top 10 Links with Highest MTTR
    const topMttrLinks = await db.execute(sql`
      SELECT 
        t.circuit_description as link_id, 
        AVG(EXTRACT(EPOCH FROM (COALESCE(t.resolved_at, NOW()) - t.created_at))) / 3600.0 as mttr_hours 
      FROM tickets t 
      JOIN issue_categories ic ON t.primary_issue_category_id = ic.id
      WHERE t.circuit_description IS NOT NULL 
      AND (ic.name ILIKE '%link down%' OR ic.name ILIKE '%packet drops%' OR ic.name ILIKE '%latency%')
      ${andTimeFilter}
      GROUP BY t.circuit_description 
      ORDER BY mttr_hours DESC 
      LIMIT 10
    `);

    const result = {
      topFaultsCustomers: topFaultsCustomers.rows,
      topDowntimeCustomers: topDowntimeCustomers.rows,
      topRepeatFaultLinks: topRepeatFaultLinks.rows,
      topMttrLinks: topMttrLinks.rows
    };

    // Store in cache for 5 hours (18000 seconds)
    inMemoryCache.set(cacheKey, result, 18000);

    return result;
  }
}

