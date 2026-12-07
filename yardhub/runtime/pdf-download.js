/* YARDHUB shared PDF download helper (PDF export download fix, 7 Dec 2026).
 *
 * One download path for every PDF export in the app. It takes PDF bytes and a
 * file name, and delivers the file to the user:
 *   1. navigator.share({files}) first, when the browser can share files —
 *      on iOS Safari this opens the native share sheet, so the user can tap
 *      "Save to Files" in one step.
 *   2. Otherwise an anchor with a `download` attribute (the pattern DOWNTIME's
 *      archive download already uses), with the object URL revoked after 10 s.
 * A share the user dismisses is a cancellation, not a failure: nothing else
 * happens and no error is shown. Any other failure throws one plain-language
 * message — the download path never fails silently.
 *
 * This file also builds the GATELOG visit-report PDF (GATELOG has no PDF file
 * at all today) with the already-vendored jsPDF, from exactly the same report
 * data and columns the HTML report shows. PDF content, services, storage,
 * permissions and existing file names are unchanged everywhere.
 *
 * Loaded by yardhub/runtime/index.html (DOWNTIME + GATELOG) and by
 * yardhub/runtime/repair-maintenance.html (R&M), after central-bank-client.js.
 */
(function(){
  'use strict';

  var DOWNLOAD_FAILURE_MESSAGE = 'The PDF could not be downloaded. Check your connection and try again.';
  var PDF_MIME_TYPE = 'application/pdf';

  function safeFileName(name){
    var value = String(name == null ? '' : name).trim();
    return value || 'report.pdf';
  }

  /* Download PDF bytes under `fileName`. Resolves to 'shared', 'downloaded'
   * or 'cancelled'. Throws Error(DOWNLOAD_FAILURE_MESSAGE) on failure. */
  async function downloadPdfBytes(blob, fileName){
    var name = safeFileName(fileName);
    if(!(blob instanceof Blob)) throw new Error(DOWNLOAD_FAILURE_MESSAGE);
    var pdfBlob = blob.type === PDF_MIME_TYPE ? blob : new Blob([blob], {type: PDF_MIME_TYPE});
    /* 1. Native share sheet first (iOS Safari: Save to Files in one step). */
    try{
      if(typeof navigator !== 'undefined' && navigator.canShare && typeof File === 'function'){
        var file = new File([pdfBlob], name, {type: PDF_MIME_TYPE});
        if(navigator.canShare({files: [file]})){
          await navigator.share({files: [file]});
          return 'shared';
        }
      }
    }catch(error){
      /* The user dismissing the share sheet is a cancellation, not a failure. */
      if(error && error.name === 'AbortError') return 'cancelled';
      /* Any other share failure (e.g. the tap is no longer "user-initiated"
       * after an async fetch) falls through to the anchor download below. */
    }
    /* 2. Anchor download (desktop, and the iOS fallback: opens the viewer,
     * from which the user can Share > Save to Files). */
    try{
      var url = URL.createObjectURL(pdfBlob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      /* Revoke late: Safari resolves the object URL after the click. The
       * existing DOWNTIME archive download already uses 10 s. */
      setTimeout(function(){ try{ URL.revokeObjectURL(url); }catch(e){} }, 10000);
      return 'downloaded';
    }catch(error){
      throw new Error(DOWNLOAD_FAILURE_MESSAGE);
    }
  }

  /* Download a PDF held as a data: URL (that is what the R&M export-url
   * "signed URL" is: the GitHub storage layer returns the bytes inline as
   * data:application/pdf;base64,...). Same result contract as above. */
  async function downloadPdfDataUrl(dataUrl, fileName){
    var blob;
    try{
      var response = await fetch(dataUrl);
      if(!response.ok) throw new Error(DOWNLOAD_FAILURE_MESSAGE);
      blob = await response.blob();
    }catch(error){
      if(error && error.message === DOWNLOAD_FAILURE_MESSAGE) throw error;
      throw new Error(DOWNLOAD_FAILURE_MESSAGE);
    }
    return downloadPdfBytes(blob, fileName);
  }

  /* ------------------------------------------------------------------ */
  /* GATELOG visit-report PDF                                            */
  /* ------------------------------------------------------------------ */

  function cleanPart(value){
    return String(value == null ? '' : value).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 60);
  }

  /* File name from the report's own period and dates — the date the report
   * code already uses. No company slug exists in the GATELOG client, so none
   * is invented: GATELOG_<PERIOD>_<from>_to_<to>.pdf, e.g.
   * GATELOG_DAILY_2026-12-07_to_2026-12-07.pdf (same R&M-style
   * <MODULE>_<slug>_<stamp>.pdf shape). */
  function gatelogReportFileName(data){
    var period = cleanPart((data && data.period) || 'REPORT').toUpperCase();
    var from = cleanPart((data && data.from) || 'undated');
    var to = cleanPart((data && data.to) || 'undated');
    return 'GATELOG_' + period + '_' + from + '_to_' + to + '.pdf';
  }

  function formatVisitDate(value){
    return new Date(String(value) + 'T12:00:00').toLocaleDateString('en-GB');
  }
  function formatTime(value, fallback){
    return value ? new Date(value).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'}) : fallback;
  }

  /* The report rows and figures for the PDF, in exactly the shape the HTML
   * report shows. `mode` is 'fresh' (the GENERATE PDF view, writeReport in
   * gatelog-day-management.js) or 'archive' (the OPEN PDF view, printReport
   * in gatelog-settings.js). The two HTML views use different columns, so the
   * PDF reproduces whichever view it was opened from — same rows, same
   * figures, no new content. Pure function: no DOM, no jsPDF, unit-testable. */
  function gatelogReportRows(data, mode){
    var report = data || {};
    var period = String(report.period || '').toUpperCase();
    var visits = Array.isArray(report.visits) ? report.visits : [];
    var assignments = Array.isArray(report.assignments) ? report.assignments : [];
    if(mode === 'archive'){
      return {
        title: 'GATELOG \u00b7 ' + period + ' REPORT',
        periodText: String(report.from || '') + ' \u2014 ' + String(report.to || '') + ' \u00b7 ' + visits.length + ' visits',
        assignmentHead: null,
        assignmentRows: [],
        assignmentEmptyText: '',
        visitHead: ['Date', 'Customer', 'Registration', 'Waste', 'Time In', 'Time Out', 'Status'],
        visitRows: visits.map(function(v){
          return [
            String(v.visit_date || ''),
            String(v.customer_name || ''),
            String(v.vehicle_registration_snapshot || ''),
            (Array.isArray(v.waste_types) ? v.waste_types : []).join(', '),
            String(v.time_in || ''),
            String(v.time_out || '\u2014'),
            String(v.status || '')
          ];
        }),
        visitEmptyText: ''
      };
    }
    return {
      title: period + ' GATELOG VISIT REPORT',
      periodText: 'Period: ' + String(report.from || '') + ' to ' + String(report.to || '') + ' \u00b7 Generated: ' + new Date().toLocaleString('en-GB'),
      assignmentHead: ['DATE', 'GATEMAN'],
      assignmentRows: assignments.map(function(a){
        return [
          new Date(String(a.duty_date) + 'T12:00:00').toLocaleDateString('en-GB', {weekday: 'long', day: '2-digit', month: 'short', year: 'numeric'}),
          String(a.gateman_name || '') + ' \u00b7 ' + (a.is_locked ? 'LOCKED' : 'NOT LOCKED')
        ];
      }),
      assignmentEmptyText: 'No Gateman assignments recorded.',
      visitHead: ['DATE', 'TIME IN', 'CUSTOMER / COMPANY', 'REG', 'WASTE TYPE(S)', 'TIME OUT / STATUS'],
      visitRows: visits.map(function(v){
        return [
          formatVisitDate(v.visit_date),
          formatTime(v.time_in, '\u2014'),
          String(v.customer_name || ''),
          String(v.vehicle_registration_snapshot || ''),
          (Array.isArray(v.waste_types) ? v.waste_types : []).join(', '),
          formatTime(v.time_out, 'ON SITE')
        ];
      }),
      visitEmptyText: 'No visits recorded for this period.'
    };
  }

  /* Load the already-vendored jsPDF + autotable (same files, same 10 s bound
   * as DOWNTIME's ensurePdfLibraries in index.html — that loader lives inside
   * the hub page's IIFE, so GATELOG cannot call it). */
  var pdfLibrariesPromise = null;
  function loadPdfScript(src){
    return new Promise(function(resolve, reject){
      var script = document.createElement('script');
      script.src = src;
      script.async = true;
      var timer = setTimeout(function(){ script.remove(); reject(new Error('PDF library load timed out. Please retry when online.')); }, 10000);
      script.onload = function(){ clearTimeout(timer); resolve(); };
      script.onerror = function(){ clearTimeout(timer); reject(new Error('Unable to load the bundled PDF library. Reload the page and retry.')); };
      document.head.appendChild(script);
    });
  }
  function ensurePdfLibraries(){
    if(window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API && window.jspdf.jsPDF.API.autoTable) return Promise.resolve(true);
    if(!pdfLibrariesPromise){
      pdfLibrariesPromise = (async function(){
        await loadPdfScript('vendor/jspdf.umd.min.js');
        await loadPdfScript('vendor/jspdf.plugin.autotable.min.js');
        if(!(window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API && window.jspdf.jsPDF.API.autoTable)) throw new Error('PDF table plugin failed to initialise.');
        return true;
      })().catch(function(error){ pdfLibrariesPromise = null; throw error; });
    }
    return pdfLibrariesPromise;
  }

  /* Build the GATELOG visit-report PDF from the same report data the HTML
   * report uses. Returns a Blob (application/pdf). */
  async function buildGatelogVisitReportPdf(data, mode){
    await ensurePdfLibraries();
    var rows = gatelogReportRows(data, mode);
    var jsPDF = window.jspdf.jsPDF;
    var pdf = new jsPDF({orientation: 'portrait', unit: 'mm', format: 'a4'});
    var pageWidth = 210, margin = 14, contentWidth = pageWidth - margin * 2;
    var ink = [31, 43, 54], muted = [105, 117, 128], line = [224, 229, 233], soft = [246, 248, 250], accent = [235, 184, 0];
    pdf.setProperties({title: rows.title, subject: 'GATELOG visit report', author: 'WS PILOT'});
    pdf.setFillColor(255, 255, 255); pdf.rect(0, 0, pageWidth, 297, 'F');
    pdf.setFillColor.apply(pdf, accent); pdf.rect(margin, 12, 10, 2.2, 'F');
    pdf.setTextColor.apply(pdf, ink); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
    pdf.text('GATELOG  /  YARD OPERATIONS', margin, 20);
    pdf.setDrawColor.apply(pdf, line); pdf.setLineWidth(0.25); pdf.line(margin, 24, pageWidth - margin, 24);
    pdf.setTextColor.apply(pdf, ink); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(18);
    pdf.text(rows.title, margin, 37, {maxWidth: contentWidth});
    pdf.setTextColor.apply(pdf, muted); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9);
    pdf.text(rows.periodText, margin, 44, {maxWidth: contentWidth});
    var y = 56;
    function sectionTable(title, head, body, emptyText){
      pdf.setTextColor.apply(pdf, ink); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9);
      pdf.text(title, margin, y);
      pdf.autoTable({
        startY: y + 4, margin: {left: margin, right: margin},
        head: [head],
        body: body.length ? body : [[emptyText]],
        theme: 'grid',
        styles: {font: 'helvetica', fontSize: 7.4, cellPadding: 2.1, textColor: ink, lineColor: line, lineWidth: 0.15, overflow: 'linebreak', valign: 'middle'},
        headStyles: {fillColor: ink, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 6.8, cellPadding: 2.4, lineColor: ink},
        alternateRowStyles: {fillColor: [250, 251, 252]}
      });
      y = pdf.lastAutoTable.finalY + 11;
      if(y > 255){ pdf.addPage(); y = 22; }
    }
    if(rows.assignmentHead) sectionTable('GATEMAN ASSIGNMENTS', rows.assignmentHead, rows.assignmentRows, rows.assignmentEmptyText);
    sectionTable('VISIT REGISTER \u00b7 ' + rows.visitRows.length + ' VISITS', rows.visitHead, rows.visitRows, rows.visitEmptyText);
    var pageCount = pdf.getNumberOfPages();
    for(var page = 1; page <= pageCount; page++){
      pdf.setPage(page);
      pdf.setDrawColor.apply(pdf, line); pdf.setLineWidth(0.2); pdf.line(margin, 284, pageWidth - margin, 284);
      pdf.setTextColor.apply(pdf, muted); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.8);
      pdf.text('GATELOG  /  VISIT REPORT', margin, 289);
      pdf.text('Page ' + page + ' of ' + pageCount, pageWidth - margin, 289, {align: 'right'});
    }
    return pdf.output('blob');
  }

  /* Build + download the GATELOG visit-report PDF. Same result contract as
   * downloadPdfBytes. Throws a plain-language message on failure. */
  async function downloadGatelogVisitReportPdf(data, mode){
    var blob = await buildGatelogVisitReportPdf(data, mode);
    return downloadPdfBytes(blob, gatelogReportFileName(data));
  }

  window.yardhubDownloadPdf = downloadPdfBytes;
  window.yardhubDownloadPdfDataUrl = downloadPdfDataUrl;
  window.yardhubDownloadPdfFailureMessage = DOWNLOAD_FAILURE_MESSAGE;
  window.yardhubGatelogReportFileName = gatelogReportFileName;
  window.yardhubGatelogReportRows = gatelogReportRows;
  window.yardhubBuildGatelogVisitReportPdf = buildGatelogVisitReportPdf;
  window.yardhubDownloadGatelogVisitReportPdf = downloadGatelogVisitReportPdf;
  window.yardhubEnsurePdfLibraries = ensurePdfLibraries;
})();
