'use client'

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { uploadAndTrainDocument } from '@/lib/ragKnowledgeBase'
import { useLyzrAgentEvents } from '@/lib/lyzrAgentEvents'
import { AgentActivityPanel } from '@/components/AgentActivityPanel'
import { cn } from '@/lib/utils'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { FiFileText, FiDownload, FiSearch, FiUpload, FiTrash2, FiChevronRight, FiClock, FiAlertCircle, FiCheckCircle, FiX, FiMenu, FiChevronLeft, FiExternalLink, FiActivity, FiLayers, FiTrendingUp, FiShield, FiBookOpen, FiList, FiEye, FiPlusCircle } from 'react-icons/fi'
import { BsBuilding, BsGraphUp, BsFileEarmarkPdf, BsFileEarmarkWord } from 'react-icons/bs'
import { HiOutlineDocumentText, HiOutlineGlobeAlt } from 'react-icons/hi'

// ----- Constants -----
const MANAGER_AGENT_ID = '6995d4226f5432d05193e57c'
const DOCUMENT_RETRIEVAL_AGENT_ID = '6995d40a795c5006ef214f59'
const MARKET_INTELLIGENCE_AGENT_ID = '6995d40b4ceab2f8e142b82e'
const REPORT_SYNTHESIS_AGENT_ID = '6995d40b4ceab2f8e142b830'
const RAG_ID = '6995d3d6e12ce168202c0068'

const ANGLE_SUGGESTIONS = ['Earnings Preview', 'Competitive Landscape', 'M&A Assessment', 'Sector Overview']

const LOADING_STEPS = [
  'Retrieving documents from knowledge base...',
  'Fetching market intelligence data...',
  'Analyzing financial metrics and comparables...',
  'Composing comprehensive research report...',
  'Finalizing report and preparing exports...',
]

const AGENTS_INFO = [
  { id: MANAGER_AGENT_ID, name: 'Research Report Coordinator', purpose: 'Orchestrates report generation workflow' },
  { id: DOCUMENT_RETRIEVAL_AGENT_ID, name: 'Document Retrieval Agent', purpose: 'Searches knowledge base for relevant documents' },
  { id: MARKET_INTELLIGENCE_AGENT_ID, name: 'Market Intelligence Agent', purpose: 'Gathers real-time market data and news' },
  { id: REPORT_SYNTHESIS_AGENT_ID, name: 'Report Synthesis Agent', purpose: 'Composes the final structured report' },
]

// ----- Interfaces -----
interface SourceCitation {
  number: number
  source: string
  url: string
}

interface ReportData {
  report_title?: string
  report_date?: string
  report_type?: string
  ticker_or_sector?: string
  executive_summary?: string
  business_overview?: string
  recent_catalysts?: string
  kpis_comparables?: string
  risks_open_questions?: string
  sources_citations?: SourceCitation[]
  analytical_angle?: string
  confidence_level?: string
}

interface ArtifactFile {
  file_url: string
  name: string
  format_type: string
}

interface SavedReport {
  id: string
  title: string
  reportType: string
  ticker: string
  angle: string
  date: string
  data: ReportData
  artifactFiles: ArtifactFile[]
}

interface UploadedFile {
  file: File
  name: string
  status: 'pending' | 'uploading' | 'done' | 'error'
  errorMsg?: string
}

// ----- Safe JSON parser -----
function safeParseResult(result: any): any {
  if (!result) return {}
  if (typeof result === 'string') {
    try { return JSON.parse(result) } catch { return { text: result } }
  }
  if (typeof result === 'object') {
    if (result.text && typeof result.text === 'string') {
      try { return JSON.parse(result.text) } catch { return result }
    }
    return result
  }
  return {}
}

// ----- Markdown Renderer -----
function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-serif font-semibold text-sm mt-3 mb-1 text-foreground">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-serif font-semibold text-base mt-3 mb-1 text-foreground">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-serif font-bold text-lg mt-4 mb-2 text-foreground">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm font-sans text-foreground/90">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm font-sans text-foreground/90">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm font-sans text-foreground/90 leading-relaxed">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

// ----- Generate unique ID -----
function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 9)
}

// ----- Sample Data -----
function getSampleReport(): ReportData {
  return {
    report_title: 'AAPL - Apple Inc. Investment Research Report',
    report_date: '2025-02-18',
    report_type: 'Company Report',
    ticker_or_sector: 'AAPL',
    executive_summary: '**Apple Inc. (AAPL)** continues to demonstrate strong fundamentals with a diversified revenue mix spanning hardware, services, and emerging product categories. The company reported $119.6B in Q1 FY2025 revenue, exceeding consensus by 3.2%. Services revenue reached a record $26.3B, growing 14% YoY, underpinning the high-margin recurring revenue thesis.\n\n### Key Investment Highlights\n- Services segment achieving 75%+ gross margins\n- iPhone 16 cycle driving upgrade momentum\n- Vision Pro entering enterprise adoption phase\n- Capital return program remains robust at $110B authorized',
    business_overview: '### Company Profile\nApple Inc. designs, manufactures, and markets smartphones, personal computers, tablets, wearables, and accessories worldwide. The company operates through five geographic segments: Americas, Europe, Greater China, Japan, and Rest of Asia Pacific.\n\n### Product Segments\n- **iPhone**: Represents ~52% of total revenue. iPhone 16 Pro lineup features A18 Pro chip with enhanced AI capabilities\n- **Mac**: ~8% of revenue. M4 chip transition driving strong ASP growth\n- **iPad**: ~7% of revenue. M4-equipped iPad Pro targeting creative professionals\n- **Wearables, Home, and Accessories**: ~10% of revenue. Apple Watch Ultra 3 and AirPods Max refresh\n- **Services**: ~23% of revenue. App Store, Apple Music, iCloud, Apple TV+, Apple Pay, AppleCare\n\n### Competitive Position\nApple maintains dominant market share in premium smartphones globally with 85%+ loyalty rates. The ecosystem lock-in through integrated hardware, software, and services creates substantial switching costs.',
    recent_catalysts: '### Positive Catalysts\n- **Apple Intelligence Launch**: Siri AI overhaul with on-device and cloud processing expected to drive upgrade cycle\n- **Q1 FY2025 Beat**: Revenue of $119.6B vs. consensus $117.9B; EPS of $2.40 vs. $2.35\n- **Services Growth Acceleration**: 14% YoY growth with expanding margins, approaching 25% of revenue mix\n- **India Manufacturing Expansion**: 20% of iPhone production now in India, reducing geopolitical risk\n\n### Headwinds\n- EU Digital Markets Act compliance costs and App Store fee restructuring\n- China market softness with -11% revenue decline in Greater China\n- DOJ antitrust investigation into App Store and default search practices',
    kpis_comparables: '### Key Performance Indicators\n- **Revenue**: $119.6B (Q1 FY25), +4.0% YoY\n- **Gross Margin**: 46.9%, up 110bps YoY\n- **Services Gross Margin**: 75.3%, record high\n- **Operating Cash Flow**: $39.9B (Q1 FY25)\n- **Free Cash Flow**: $36.2B (Q1 FY25)\n- **Net Income**: $36.3B, +7.1% YoY\n\n### Comparable Set\n| Company | P/E (FWD) | EV/EBITDA | Rev Growth | Gross Margin |\n|---------|-----------|-----------|------------|-------------|\n| AAPL | 31.2x | 26.8x | 4.0% | 46.9% |\n| MSFT | 33.5x | 25.1x | 12.3% | 69.4% |\n| GOOGL | 22.1x | 17.3x | 15.1% | 57.6% |\n| AMZN | 38.7x | 18.9x | 12.8% | 48.3% |',
    risks_open_questions: '### Key Risks\n- **Regulatory Risk**: EU DMA, DOJ antitrust, and potential App Store fee changes could impact Services margins by 200-300bps\n- **China Exposure**: Greater China represents ~17% of revenue; geopolitical tensions and Huawei competition remain headwinds\n- **AI Execution Risk**: Apple Intelligence is late to market vs. Google and Samsung AI features; adoption rates remain uncertain\n- **Valuation Premium**: Trading at 31.2x forward P/E vs. 5-year average of 27.5x; limited margin of safety\n\n### Open Questions\n1. Can Apple Intelligence drive a material iPhone upgrade super-cycle in FY2026?\n2. Will Vision Pro achieve meaningful enterprise traction or remain a niche product?\n3. How will regulatory changes in the EU impact the Services revenue trajectory?\n4. Is the India manufacturing shift sufficient to de-risk China supply chain concerns?',
    sources_citations: [
      { number: 1, source: 'Apple Inc. Q1 FY2025 Earnings Release', url: 'https://investor.apple.com/earnings' },
      { number: 2, source: 'SEC Form 10-Q Filing (January 2025)', url: 'https://sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=AAPL' },
      { number: 3, source: 'Bloomberg Intelligence - Apple Sector Analysis', url: 'https://bloomberg.com/professional/solution/bloomberg-intelligence/' },
      { number: 4, source: 'Morgan Stanley Research Note - AAPL Overweight', url: 'https://morganstanley.com/ideas/apple-stock' },
      { number: 5, source: 'IDC Worldwide Smartphone Market Tracker Q4 2024', url: 'https://idc.com/promo/smartphone-market-share' },
    ],
    analytical_angle: 'Earnings Preview',
    confidence_level: 'High',
  }
}

// ----- Sub-components defined as functions -----

function SidebarNav({
  activeView,
  setActiveView,
  collapsed,
  setCollapsed,
}: {
  activeView: 'builder' | 'history'
  setActiveView: (v: 'builder' | 'history') => void
  collapsed: boolean
  setCollapsed: (v: boolean) => void
}) {
  return (
    <div className={cn("flex flex-col h-full bg-card border-r border-border/40 transition-all duration-300", collapsed ? "w-16" : "w-[250px]")}>
      <div className="flex items-center gap-3 p-4 border-b border-border/40">
        {!collapsed && (
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary text-primary-foreground">
              <FiFileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="font-serif font-bold text-base text-foreground truncate">IBD Research Agent</h1>
            </div>
          </div>
        )}
        {collapsed && (
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-primary text-primary-foreground mx-auto">
            <FiFileText className="w-4 h-4" />
          </div>
        )}
        <button onClick={() => setCollapsed(!collapsed)} className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground">
          {collapsed ? <FiMenu className="w-4 h-4" /> : <FiChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        <button onClick={() => setActiveView('builder')} className={cn("flex items-center gap-3 w-full px-3 py-2.5 rounded-md text-sm font-sans transition-colors", activeView === 'builder' ? "bg-primary text-primary-foreground" : "text-foreground/70 hover:bg-muted hover:text-foreground")}>
          <FiPlusCircle className="w-4 h-4 flex-shrink-0" />
          {!collapsed && <span>Report Builder</span>}
        </button>
        <button onClick={() => setActiveView('history')} className={cn("flex items-center gap-3 w-full px-3 py-2.5 rounded-md text-sm font-sans transition-colors", activeView === 'history' ? "bg-primary text-primary-foreground" : "text-foreground/70 hover:bg-muted hover:text-foreground")}>
          <FiClock className="w-4 h-4 flex-shrink-0" />
          {!collapsed && <span>Report History</span>}
        </button>
      </nav>

      {!collapsed && (
        <div className="p-3 border-t border-border/40">
          <div className="space-y-2">
            {AGENTS_INFO.map((agent) => (
              <div key={agent.id} className="flex items-start gap-2 p-2 rounded bg-muted/50">
                <div className="w-1.5 h-1.5 rounded-full bg-green-500 mt-1.5 flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] font-sans font-medium text-foreground truncate">{agent.name}</p>
                  <p className="text-[10px] font-sans text-muted-foreground truncate">{agent.purpose}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function ReportSection({ title, content, icon }: { title: string; content?: string; icon: React.ReactNode }) {
  if (!content) return null
  return (
    <AccordionItem value={title} className="border border-border/40 rounded-lg mb-3 overflow-hidden bg-card">
      <AccordionTrigger className="px-4 py-3 hover:bg-muted/50 text-sm font-serif font-semibold text-foreground [&[data-state=open]>svg]:rotate-180">
        <div className="flex items-center gap-2">
          {icon}
          <span>{title}</span>
        </div>
      </AccordionTrigger>
      <AccordionContent className="px-4 pb-4">
        {renderMarkdown(content)}
      </AccordionContent>
    </AccordionItem>
  )
}

function ConfidenceBadge({ level }: { level?: string }) {
  if (!level) return null
  const colorMap: Record<string, string> = {
    High: 'bg-green-100 text-green-800 border-green-200',
    Medium: 'bg-amber-100 text-amber-800 border-amber-200',
    Low: 'bg-red-100 text-red-800 border-red-200',
  }
  const color = colorMap[level] ?? 'bg-muted text-muted-foreground border-border'
  return <Badge variant="outline" className={cn("text-xs font-sans", color)}>{level} Confidence</Badge>
}

function FileDropzone({
  uploadedFiles,
  onFilesSelect,
  onRemoveFile,
  maxFiles,
}: {
  uploadedFiles: UploadedFile[]
  onFilesSelect: (files: FileList) => void
  onRemoveFile: (idx: number) => void
  maxFiles: number
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelect(e.dataTransfer.files)
    }
  }, [onFilesSelect])

  return (
    <div className="space-y-2">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={cn("flex flex-col items-center justify-center p-4 border-2 border-dashed rounded-lg cursor-pointer transition-colors", dragOver ? "border-primary bg-primary/5" : "border-border/60 hover:border-primary/50 bg-muted/30")}
      >
        <FiUpload className="w-5 h-5 text-muted-foreground mb-2" />
        <p className="text-xs font-sans text-muted-foreground text-center">
          Drop PDFs here or click to browse
        </p>
        <p className="text-[10px] font-sans text-muted-foreground/70 mt-1">
          Up to {maxFiles} files (PDF only)
        </p>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onFilesSelect(e.target.files)
              e.target.value = ''
            }
          }}
        />
      </div>
      {uploadedFiles.length > 0 && (
        <div className="space-y-1.5">
          {uploadedFiles.map((f, idx) => (
            <div key={idx} className="flex items-center gap-2 px-3 py-2 rounded-md bg-muted/50 border border-border/30">
              <BsFileEarmarkPdf className="w-3.5 h-3.5 text-red-600 flex-shrink-0" />
              <span className="text-xs font-sans truncate flex-1">{f.name}</span>
              {f.status === 'uploading' && <div className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />}
              {f.status === 'done' && <FiCheckCircle className="w-3.5 h-3.5 text-green-600 flex-shrink-0" />}
              {f.status === 'error' && (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger><FiAlertCircle className="w-3.5 h-3.5 text-destructive flex-shrink-0" /></TooltipTrigger>
                    <TooltipContent><p className="text-xs">{f.errorMsg ?? 'Upload failed'}</p></TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
              <button onClick={(e) => { e.stopPropagation(); onRemoveFile(idx) }} className="p-0.5 hover:bg-muted rounded text-muted-foreground hover:text-foreground">
                <FiX className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function LoadingSteps({ currentStep, progress }: { currentStep: number; progress: number }) {
  return (
    <div className="space-y-4 p-6">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-serif font-semibold text-foreground">Generating Research Report</p>
      </div>
      <Progress value={progress} className="h-1.5" />
      <div className="space-y-2 mt-4">
        {LOADING_STEPS.map((step, idx) => (
          <div key={idx} className="flex items-center gap-2">
            {idx < currentStep ? (
              <FiCheckCircle className="w-3.5 h-3.5 text-green-600 flex-shrink-0" />
            ) : idx === currentStep ? (
              <div className="w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin flex-shrink-0" />
            ) : (
              <div className="w-3.5 h-3.5 rounded-full border border-border flex-shrink-0" />
            )}
            <span className={cn("text-xs font-sans", idx <= currentStep ? "text-foreground" : "text-muted-foreground")}>{step}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function ReportPreview({
  reportData,
  artifactFiles,
}: {
  reportData: ReportData | null
  artifactFiles: ArtifactFile[]
}) {
  if (!reportData) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center p-8">
        <HiOutlineDocumentText className="w-16 h-16 text-muted-foreground/30 mb-4" />
        <h3 className="font-serif text-lg font-semibold text-foreground/60 mb-2">No Report Generated</h3>
        <p className="text-sm font-sans text-muted-foreground max-w-sm">
          Configure your report parameters on the left panel and click Generate Report to create a comprehensive IBD-style research report.
        </p>
      </div>
    )
  }

  const safeSourcesCitations = Array.isArray(reportData?.sources_citations) ? reportData.sources_citations : []
  const safePdfFiles = Array.isArray(artifactFiles) ? artifactFiles.filter(f => f?.format_type === 'pdf' || f?.name?.endsWith('.pdf') || f?.file_url?.endsWith('.pdf')) : []
  const safeDocxFiles = Array.isArray(artifactFiles) ? artifactFiles.filter(f => f?.format_type === 'docx' || f?.name?.endsWith('.docx') || f?.file_url?.endsWith('.docx')) : []
  const safeAllFiles = Array.isArray(artifactFiles) ? artifactFiles : []

  return (
    <div className="flex flex-col h-full">
      <ScrollArea className="flex-1">
        <div className="p-6 space-y-4">
          {/* Report Header */}
          <div className="pb-4 border-b border-border/40">
            <div className="flex items-start justify-between gap-4 mb-3">
              <div className="min-w-0 flex-1">
                <h2 className="font-serif text-xl font-bold text-foreground leading-tight">{reportData?.report_title ?? 'Untitled Report'}</h2>
                <div className="flex items-center gap-3 mt-2 flex-wrap">
                  {reportData?.report_type && <Badge variant="secondary" className="text-xs font-sans">{reportData.report_type}</Badge>}
                  {reportData?.ticker_or_sector && <Badge variant="outline" className="text-xs font-sans">{reportData.ticker_or_sector}</Badge>}
                  {reportData?.analytical_angle && <Badge variant="outline" className="text-xs font-sans bg-accent/10 text-accent-foreground border-accent/30">{reportData.analytical_angle}</Badge>}
                  <ConfidenceBadge level={reportData?.confidence_level} />
                </div>
              </div>
              {reportData?.report_date && (
                <div className="flex items-center gap-1.5 text-xs font-sans text-muted-foreground whitespace-nowrap">
                  <FiClock className="w-3 h-3" />
                  <span>{reportData.report_date}</span>
                </div>
              )}
            </div>
          </div>

          {/* Report Sections */}
          <Accordion type="multiple" defaultValue={['Executive Summary', 'Business Overview', 'Recent Catalysts & News', 'KPIs & Comparable Set', 'Risks & Open Questions', 'Sources & Citations']}>
            <ReportSection
              title="Executive Summary"
              content={reportData?.executive_summary}
              icon={<FiBookOpen className="w-4 h-4 text-primary" />}
            />
            <ReportSection
              title="Business Overview"
              content={reportData?.business_overview}
              icon={<BsBuilding className="w-4 h-4 text-primary" />}
            />
            <ReportSection
              title="Recent Catalysts & News"
              content={reportData?.recent_catalysts}
              icon={<FiTrendingUp className="w-4 h-4 text-primary" />}
            />
            <ReportSection
              title="KPIs & Comparable Set"
              content={reportData?.kpis_comparables}
              icon={<BsGraphUp className="w-4 h-4 text-primary" />}
            />
            <ReportSection
              title="Risks & Open Questions"
              content={reportData?.risks_open_questions}
              icon={<FiShield className="w-4 h-4 text-primary" />}
            />

            {/* Sources & Citations */}
            {safeSourcesCitations.length > 0 && (
              <AccordionItem value="Sources & Citations" className="border border-border/40 rounded-lg mb-3 overflow-hidden bg-card">
                <AccordionTrigger className="px-4 py-3 hover:bg-muted/50 text-sm font-serif font-semibold text-foreground [&[data-state=open]>svg]:rotate-180">
                  <div className="flex items-center gap-2">
                    <FiList className="w-4 h-4 text-primary" />
                    <span>Sources & Citations</span>
                    <Badge variant="secondary" className="text-[10px] ml-1">{safeSourcesCitations.length}</Badge>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-4 pb-4">
                  <div className="space-y-2">
                    {safeSourcesCitations.map((src, idx) => (
                      <div key={idx} className="flex items-start gap-3 p-2.5 rounded-md bg-muted/30 border border-border/20">
                        <span className="flex items-center justify-center w-5 h-5 rounded-full bg-primary/10 text-primary text-[10px] font-sans font-bold flex-shrink-0 mt-0.5">
                          {src?.number ?? idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-sans font-medium text-foreground">{src?.source ?? 'Unknown Source'}</p>
                          {src?.url && (
                            <a href={src.url} target="_blank" rel="noopener noreferrer" className="text-[11px] font-sans text-primary hover:underline flex items-center gap-1 mt-0.5 break-all">
                              <FiExternalLink className="w-2.5 h-2.5 flex-shrink-0" />
                              <span className="truncate">{src.url}</span>
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </AccordionContent>
              </AccordionItem>
            )}
          </Accordion>
        </div>
      </ScrollArea>

      {/* Sticky Export Bar */}
      <div className="border-t border-border/40 bg-card p-3 flex items-center justify-between">
        <p className="text-xs font-sans text-muted-foreground">
          {safeAllFiles.length > 0 ? `${safeAllFiles.length} export file(s) available` : 'Generate a report to enable export'}
        </p>
        <div className="flex items-center gap-2">
          {safePdfFiles.length > 0 ? (
            safePdfFiles.map((f, idx) => (
              <a key={idx} href={f?.file_url} target="_blank" rel="noopener noreferrer" download>
                <Button size="sm" variant="outline" className="text-xs font-sans gap-1.5">
                  <BsFileEarmarkPdf className="w-3 h-3 text-red-600" />
                  Export PDF
                </Button>
              </a>
            ))
          ) : (
            <Button size="sm" variant="outline" disabled className="text-xs font-sans gap-1.5">
              <BsFileEarmarkPdf className="w-3 h-3" />
              Export PDF
            </Button>
          )}
          {safeDocxFiles.length > 0 ? (
            safeDocxFiles.map((f, idx) => (
              <a key={idx} href={f?.file_url} target="_blank" rel="noopener noreferrer" download>
                <Button size="sm" variant="outline" className="text-xs font-sans gap-1.5">
                  <BsFileEarmarkWord className="w-3 h-3 text-blue-600" />
                  Export DOCX
                </Button>
              </a>
            ))
          ) : (
            <Button size="sm" variant="outline" disabled className="text-xs font-sans gap-1.5">
              <BsFileEarmarkWord className="w-3 h-3" />
              Export DOCX
            </Button>
          )}
          {safeAllFiles.length > 0 && safeAllFiles.filter(f => !f?.name?.endsWith('.pdf') && !f?.name?.endsWith('.docx') && f?.format_type !== 'pdf' && f?.format_type !== 'docx').map((f, idx) => (
            <a key={idx} href={f?.file_url} target="_blank" rel="noopener noreferrer" download>
              <Button size="sm" variant="outline" className="text-xs font-sans gap-1.5">
                <FiDownload className="w-3 h-3" />
                {f?.name ?? 'Download'}
              </Button>
            </a>
          ))}
        </div>
      </div>
    </div>
  )
}

function ReportHistoryView({
  reports,
  onView,
  onDelete,
}: {
  reports: SavedReport[]
  onView: (r: SavedReport) => void
  onDelete: (id: string) => void
}) {
  const [searchTerm, setSearchTerm] = useState('')
  const [filterType, setFilterType] = useState<'all' | 'Company Report' | 'Industry Report'>('all')

  const filtered = useMemo(() => {
    return reports.filter((r) => {
      const matchesType = filterType === 'all' || r.reportType === filterType
      const matchesSearch = !searchTerm || r.title.toLowerCase().includes(searchTerm.toLowerCase()) || r.ticker.toLowerCase().includes(searchTerm.toLowerCase())
      return matchesType && matchesSearch
    })
  }, [reports, searchTerm, filterType])

  return (
    <div className="flex flex-col h-full">
      <div className="p-6 border-b border-border/40">
        <h2 className="font-serif text-xl font-bold text-foreground mb-4">Report History</h2>
        <div className="flex items-center gap-3">
          <div className="relative flex-1">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input placeholder="Search by title or ticker..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-9 text-xs font-sans h-9" />
          </div>
          <div className="flex items-center gap-1 bg-muted rounded-md p-0.5">
            {(['all', 'Company Report', 'Industry Report'] as const).map((t) => (
              <button key={t} onClick={() => setFilterType(t)} className={cn("px-2.5 py-1.5 rounded text-xs font-sans transition-colors", filterType === t ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                {t === 'all' ? 'All' : t === 'Company Report' ? 'Company' : 'Industry'}
              </button>
            ))}
          </div>
        </div>
      </div>
      <ScrollArea className="flex-1">
        <div className="p-6 space-y-3">
          {filtered.length === 0 ? (
            <div className="text-center py-12">
              <FiClock className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm font-sans text-muted-foreground">
                {reports.length === 0 ? 'No reports generated yet' : 'No reports match your filters'}
              </p>
            </div>
          ) : (
            filtered.map((report) => (
              <Card key={report.id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-serif font-semibold text-sm text-foreground truncate">{report.title}</h3>
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        <Badge variant="secondary" className="text-[10px] font-sans">{report.reportType}</Badge>
                        {report.ticker && <Badge variant="outline" className="text-[10px] font-sans">{report.ticker}</Badge>}
                        {report.angle && <Badge variant="outline" className="text-[10px] font-sans bg-accent/10 border-accent/30">{report.angle}</Badge>}
                      </div>
                      <div className="flex items-center gap-1.5 mt-2 text-[11px] font-sans text-muted-foreground">
                        <FiClock className="w-3 h-3" />
                        <span>{report.date}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => onView(report)} className="text-xs gap-1 h-7 px-2">
                        <FiEye className="w-3 h-3" />
                        View
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => onDelete(report.id)} className="text-xs gap-1 h-7 px-2 text-destructive hover:text-destructive">
                        <FiTrash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  )
}

// ----- Main Page Component -----
export default function Page() {
  // --- Navigation ---
  const [activeView, setActiveView] = useState<'builder' | 'history'>('builder')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)

  // --- Report Builder State ---
  const [reportType, setReportType] = useState<'company' | 'industry'>('company')
  const [tickerOrName, setTickerOrName] = useState('')
  const [analyticalAngle, setAnalyticalAngle] = useState('')
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([])
  const [isGenerating, setIsGenerating] = useState(false)
  const [loadingStep, setLoadingStep] = useState(0)
  const [loadingProgress, setLoadingProgress] = useState(0)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  // --- Report Data ---
  const [reportData, setReportData] = useState<ReportData | null>(null)
  const [artifactFiles, setArtifactFiles] = useState<ArtifactFile[]>([])

  // --- Report History ---
  const [savedReports, setSavedReports] = useState<SavedReport[]>([])

  // --- Sample Data Toggle ---
  const [showSampleData, setShowSampleData] = useState(false)

  // --- Session ---
  const [sessionId, setSessionId] = useState<string | null>(null)

  // --- Agent Activity ---
  const [showActivityPanel, setShowActivityPanel] = useState(false)
  const agentActivity = useLyzrAgentEvents(sessionId)

  // --- Load saved reports from localStorage ---
  useEffect(() => {
    try {
      const stored = localStorage.getItem('ibd_research_reports')
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) {
          setSavedReports(parsed)
        }
      }
    } catch {
      // Ignore parse errors
    }
  }, [])

  // --- Save reports to localStorage ---
  const saveReportsToStorage = useCallback((reports: SavedReport[]) => {
    try {
      localStorage.setItem('ibd_research_reports', JSON.stringify(reports))
    } catch {
      // Ignore storage errors
    }
  }, [])

  // --- Loading animation ---
  useEffect(() => {
    if (!isGenerating) return
    const stepInterval = setInterval(() => {
      setLoadingStep((prev) => {
        if (prev < LOADING_STEPS.length - 1) return prev + 1
        return prev
      })
    }, 8000)
    const progressInterval = setInterval(() => {
      setLoadingProgress((prev) => {
        if (prev < 90) return prev + 1
        return prev
      })
    }, 500)
    return () => {
      clearInterval(stepInterval)
      clearInterval(progressInterval)
    }
  }, [isGenerating])

  // --- Sample data effect ---
  useEffect(() => {
    if (showSampleData) {
      setReportType('company')
      setTickerOrName('AAPL')
      setAnalyticalAngle('Earnings Preview')
      setReportData(getSampleReport())
      setArtifactFiles([])
    } else {
      setTickerOrName('')
      setAnalyticalAngle('')
      setReportData(null)
      setArtifactFiles([])
    }
  }, [showSampleData])

  // --- Handle file selection ---
  const handleFilesSelect = useCallback((fileList: FileList) => {
    const newFiles: UploadedFile[] = []
    const currentCount = uploadedFiles.length
    const maxFiles = 3
    for (let i = 0; i < fileList.length && currentCount + newFiles.length < maxFiles; i++) {
      const file = fileList[i]
      if (file.type === 'application/pdf') {
        newFiles.push({ file, name: file.name, status: 'pending' })
      }
    }
    if (newFiles.length > 0) {
      setUploadedFiles((prev) => [...prev, ...newFiles])
    }
  }, [uploadedFiles.length])

  // --- Remove uploaded file ---
  const handleRemoveFile = useCallback((idx: number) => {
    setUploadedFiles((prev) => prev.filter((_, i) => i !== idx))
  }, [])

  // --- Upload files to knowledge base ---
  const uploadFilesToKB = useCallback(async () => {
    const pendingFiles = uploadedFiles.filter((f) => f.status === 'pending')
    if (pendingFiles.length === 0) return

    for (let i = 0; i < uploadedFiles.length; i++) {
      if (uploadedFiles[i].status !== 'pending') continue
      setUploadedFiles((prev) => prev.map((f, idx) => idx === i ? { ...f, status: 'uploading' as const } : f))
      try {
        const result = await uploadAndTrainDocument(RAG_ID, uploadedFiles[i].file)
        if (result.success) {
          setUploadedFiles((prev) => prev.map((f, idx) => idx === i ? { ...f, status: 'done' as const } : f))
        } else {
          setUploadedFiles((prev) => prev.map((f, idx) => idx === i ? { ...f, status: 'error' as const, errorMsg: result.error ?? 'Upload failed' } : f))
        }
      } catch (err) {
        setUploadedFiles((prev) => prev.map((f, idx) => idx === i ? { ...f, status: 'error' as const, errorMsg: 'Network error during upload' } : f))
      }
    }
  }, [uploadedFiles])

  // --- Generate Report ---
  const handleGenerateReport = useCallback(async () => {
    if (!tickerOrName.trim()) {
      setErrorMessage('Please enter a ticker symbol, company name, or industry/sector name.')
      return
    }

    setErrorMessage(null)
    setSuccessMessage(null)
    setIsGenerating(true)
    setLoadingStep(0)
    setLoadingProgress(0)
    setReportData(null)
    setArtifactFiles([])

    const newSessionId = generateId()
    setSessionId(newSessionId)
    agentActivity.reset()
    agentActivity.setProcessing(true)

    // Upload pending files first
    const pendingFiles = uploadedFiles.filter((f) => f.status === 'pending')
    if (pendingFiles.length > 0) {
      await uploadFilesToKB()
    }

    const typeLabel = reportType === 'company' ? 'Company Report' : 'Industry Report'
    const message = `Generate a ${typeLabel} report for ${tickerOrName.trim()}.${analyticalAngle ? ` Analytical angle: ${analyticalAngle}.` : ''} Please provide a comprehensive IBD-style research report with executive summary, business overview, recent catalysts, KPIs and comparables, risks, and full citations.`

    try {
      const result = await callAIAgent(message, MANAGER_AGENT_ID, {
        session_id: newSessionId,
      })

      if (result.success) {
        const parsed = safeParseResult(result?.response?.result)
        setReportData(parsed)

        const files = Array.isArray(result?.module_outputs?.artifact_files) ? result.module_outputs.artifact_files : []
        setArtifactFiles(files as ArtifactFile[])

        setLoadingProgress(100)
        setSuccessMessage('Report generated successfully!')

        // Save to history
        const savedReport: SavedReport = {
          id: generateId(),
          title: parsed?.report_title ?? `${typeLabel} - ${tickerOrName.trim()}`,
          reportType: parsed?.report_type ?? typeLabel,
          ticker: parsed?.ticker_or_sector ?? tickerOrName.trim(),
          angle: parsed?.analytical_angle ?? analyticalAngle,
          date: parsed?.report_date ?? new Date().toISOString().split('T')[0],
          data: parsed,
          artifactFiles: files as ArtifactFile[],
        }
        setSavedReports((prev) => {
          const updated = [savedReport, ...prev]
          saveReportsToStorage(updated)
          return updated
        })
      } else {
        setErrorMessage(result?.error ?? result?.response?.message ?? 'Failed to generate report. Please try again.')
      }
    } catch (err) {
      setErrorMessage('An unexpected error occurred. Please try again.')
    } finally {
      setIsGenerating(false)
      agentActivity.setProcessing(false)
    }
  }, [tickerOrName, reportType, analyticalAngle, uploadedFiles, uploadFilesToKB, agentActivity, saveReportsToStorage])

  // --- View saved report ---
  const handleViewReport = useCallback((report: SavedReport) => {
    setReportData(report.data)
    setArtifactFiles(report.artifactFiles)
    setActiveView('builder')
    setTickerOrName(report.ticker)
    setReportType(report.reportType === 'Industry Report' ? 'industry' : 'company')
    setAnalyticalAngle(report.angle)
  }, [])

  // --- Delete saved report ---
  const handleDeleteReport = useCallback((id: string) => {
    setSavedReports((prev) => {
      const updated = prev.filter((r) => r.id !== id)
      saveReportsToStorage(updated)
      return updated
    })
  }, [saveReportsToStorage])

  return (
    <TooltipProvider>
      <div className="flex h-screen overflow-hidden bg-background">
        {/* Sidebar */}
        <SidebarNav
          activeView={activeView}
          setActiveView={setActiveView}
          collapsed={sidebarCollapsed}
          setCollapsed={setSidebarCollapsed}
        />

        {/* Main Content */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Top bar */}
          <div className="flex items-center justify-between px-6 py-3 border-b border-border/40 bg-card/50">
            <div className="flex items-center gap-2">
              <h2 className="font-serif text-base font-semibold text-foreground">
                {activeView === 'builder' ? 'Report Builder' : 'Report History'}
              </h2>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Label htmlFor="sample-toggle" className="text-xs font-sans text-muted-foreground cursor-pointer">Sample Data</Label>
                <Switch id="sample-toggle" checked={showSampleData} onCheckedChange={setShowSampleData} />
              </div>
              <Separator orientation="vertical" className="h-5" />
              <Button variant="outline" size="sm" onClick={() => setShowActivityPanel(!showActivityPanel)} className="text-xs font-sans gap-1.5">
                <FiActivity className="w-3.5 h-3.5" />
                Agent Activity
                {agentActivity.isProcessing && <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />}
              </Button>
            </div>
          </div>

          {/* Content Area */}
          <div className="flex-1 flex overflow-hidden">
            {activeView === 'builder' ? (
              <div className="flex-1 flex overflow-hidden">
                {/* Input Panel */}
                <div className="w-[380px] flex-shrink-0 border-r border-border/40 flex flex-col overflow-hidden bg-card/30">
                  <ScrollArea className="flex-1">
                    <div className="p-6 space-y-6">
                      {/* Report Type Toggle */}
                      <div className="space-y-2">
                        <Label className="text-xs font-sans font-medium text-foreground">Report Type</Label>
                        <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
                          <button onClick={() => setReportType('company')} className={cn("flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md text-xs font-sans transition-all", reportType === 'company' ? "bg-card text-foreground shadow-sm font-medium" : "text-muted-foreground hover:text-foreground")}>
                            <BsBuilding className="w-3.5 h-3.5" />
                            Company Report
                          </button>
                          <button onClick={() => setReportType('industry')} className={cn("flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md text-xs font-sans transition-all", reportType === 'industry' ? "bg-card text-foreground shadow-sm font-medium" : "text-muted-foreground hover:text-foreground")}>
                            <HiOutlineGlobeAlt className="w-3.5 h-3.5" />
                            Industry Report
                          </button>
                        </div>
                      </div>

                      {/* Ticker / Name Input */}
                      <div className="space-y-2">
                        <Label className="text-xs font-sans font-medium text-foreground">
                          {reportType === 'company' ? 'Ticker Symbol or Company Name' : 'Industry / Sector Name'}
                        </Label>
                        <div className="relative">
                          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                          <Input
                            placeholder={reportType === 'company' ? 'e.g., AAPL or Apple Inc.' : 'e.g., Electric Vehicles, Cloud Computing'}
                            value={tickerOrName}
                            onChange={(e) => setTickerOrName(e.target.value)}
                            className="pl-9 text-sm font-sans h-10"
                          />
                        </div>
                      </div>

                      {/* Analytical Angle */}
                      <div className="space-y-2">
                        <Label className="text-xs font-sans font-medium text-foreground">
                          Analytical Angle <span className="text-muted-foreground">(optional)</span>
                        </Label>
                        <Input
                          placeholder="e.g., Earnings Preview, M&A Assessment"
                          value={analyticalAngle}
                          onChange={(e) => setAnalyticalAngle(e.target.value)}
                          className="text-sm font-sans h-10"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {ANGLE_SUGGESTIONS.map((angle) => (
                            <button
                              key={angle}
                              onClick={() => setAnalyticalAngle(angle)}
                              className={cn("px-2.5 py-1 rounded-full text-[11px] font-sans border transition-colors", analyticalAngle === angle ? "bg-primary text-primary-foreground border-primary" : "bg-muted/50 text-muted-foreground border-border/40 hover:border-primary/50 hover:text-foreground")}
                            >
                              {angle}
                            </button>
                          ))}
                        </div>
                      </div>

                      <Separator className="bg-border/30" />

                      {/* File Upload */}
                      <div className="space-y-2">
                        <Label className="text-xs font-sans font-medium text-foreground">
                          Supplementary Documents <span className="text-muted-foreground">(optional)</span>
                        </Label>
                        <FileDropzone
                          uploadedFiles={uploadedFiles}
                          onFilesSelect={handleFilesSelect}
                          onRemoveFile={handleRemoveFile}
                          maxFiles={3}
                        />
                      </div>

                      <Separator className="bg-border/30" />

                      {/* Error/Success Messages */}
                      {errorMessage && (
                        <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
                          <FiAlertCircle className="w-4 h-4 text-destructive flex-shrink-0 mt-0.5" />
                          <p className="text-xs font-sans text-destructive">{errorMessage}</p>
                        </div>
                      )}
                      {successMessage && (
                        <div className="flex items-start gap-2 p-3 rounded-lg bg-green-50 border border-green-200">
                          <FiCheckCircle className="w-4 h-4 text-green-600 flex-shrink-0 mt-0.5" />
                          <p className="text-xs font-sans text-green-700">{successMessage}</p>
                        </div>
                      )}

                      {/* Generate Button */}
                      <Button
                        onClick={handleGenerateReport}
                        disabled={isGenerating || !tickerOrName.trim()}
                        className="w-full h-11 font-sans font-medium text-sm gap-2"
                      >
                        {isGenerating ? (
                          <>
                            <div className="w-4 h-4 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
                            Generating Report...
                          </>
                        ) : (
                          <>
                            <FiFileText className="w-4 h-4" />
                            Generate Report
                          </>
                        )}
                      </Button>
                    </div>
                  </ScrollArea>
                </div>

                {/* Report Preview Panel */}
                <div className="flex-1 flex flex-col overflow-hidden">
                  {isGenerating ? (
                    <div className="flex-1 flex items-center justify-center bg-card/20">
                      <Card className="w-full max-w-md mx-6 shadow-lg">
                        <LoadingSteps currentStep={loadingStep} progress={loadingProgress} />
                      </Card>
                    </div>
                  ) : (
                    <ReportPreview reportData={reportData} artifactFiles={artifactFiles} />
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-hidden">
                <ReportHistoryView
                  reports={savedReports}
                  onView={handleViewReport}
                  onDelete={handleDeleteReport}
                />
              </div>
            )}

            {/* Agent Activity Side Panel */}
            {showActivityPanel && (
              <div className="w-[340px] flex-shrink-0 border-l border-border/40 overflow-hidden">
                <AgentActivityPanel
                  isConnected={agentActivity.isConnected}
                  events={agentActivity.events}
                  thinkingEvents={agentActivity.thinkingEvents}
                  lastThinkingMessage={agentActivity.lastThinkingMessage}
                  activeAgentId={agentActivity.activeAgentId}
                  activeAgentName={agentActivity.activeAgentName}
                  isProcessing={agentActivity.isProcessing}
                  className="h-full rounded-none border-0"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </TooltipProvider>
  )
}
