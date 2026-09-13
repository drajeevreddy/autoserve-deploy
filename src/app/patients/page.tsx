"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { calculateAge, cn, formatDate } from "@/lib/utils";
import { ChevronDown, Download, Filter, Plus, Search, SlidersHorizontal, Users } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { getPatients } from "@/lib/queries";
import { downloadCSV, EXPORT_CONFIGS } from "@/lib/export-csv";

interface Patient {
  id: string;
  first_name: string;
  last_name: string;
  date_of_birth: string;
  gender: string;
  phone: string;
  email?: string;
  blood_group: string;
  last_visit: string;
  status: string;
  diagnosis: string;
  created_at?: string;
}

type StatusFilter = "all" | "active" | "inactive";

const PAGE_SIZE = 10;

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

export default function PatientsPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [bloodGroupFilter, setBloodGroupFilter] = useState<string>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const filtersRef = useRef<HTMLDivElement>(null);
  const searchParams = useSearchParams();

  useEffect(() => {
    getPatients().then((data) => {
      setPatients(data as Patient[]);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  // The global header search navigates to /patients?q=<query>; prefill the
  // existing client-side search so the results are actually filtered.
  useEffect(() => {
    const q = searchParams.get("q");
    if (q) setSearchQuery(q);
  }, [searchParams]);

  // Dismiss the filter popover on outside click.
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (filtersRef.current && !filtersRef.current.contains(e.target as Node)) setFiltersOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Any change to the query or filters starts the result set again at page 1.
  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusFilter, bloodGroupFilter]);

  const bloodGroupOptions = useMemo(
    () => Array.from(new Set(patients.map((p) => p.blood_group).filter(Boolean))).sort(),
    [patients]
  );

  const query = searchQuery.trim().toLowerCase();
  const filteredPatients = patients.filter((p) => {
    const matchesSearch =
      query.length === 0 ||
      `${p.first_name} ${p.last_name}`.toLowerCase().includes(query) ||
      p.id.toLowerCase().includes(query) ||
      (p.phone && p.phone.includes(searchQuery.trim()));
    const matchesStatus =
      statusFilter === "all" || (p.status || "").toLowerCase() === statusFilter;
    const matchesBloodGroup =
      bloodGroupFilter === "all" || p.blood_group === bloodGroupFilter;
    return matchesSearch && matchesStatus && matchesBloodGroup;
  });

  const activeFilterCount =
    (statusFilter !== "all" ? 1 : 0) + (bloodGroupFilter !== "all" ? 1 : 0);

  const totalPages = Math.max(1, Math.ceil(filteredPatients.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const pagedPatients = filteredPatients.slice(startIndex, startIndex + PAGE_SIZE);

  const clearFilters = () => {
    setStatusFilter("all");
    setBloodGroupFilter("all");
  };

  const handleExport = () => {
    if (filteredPatients.length === 0) return;
    // Export exactly what the user is looking at: the filtered row set.
    downloadCSV(EXPORT_CONFIGS.patients(filteredPatients));
  };

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-primary">Patients</h1>
          <p className="text-sm text-secondary">
            Manage patient records and medical history
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={filteredPatients.length === 0}
          >
            <Download className="h-4 w-4" />
            Export
          </Button>
          <Link href="/patients/new">
            <Button size="sm">
              <Plus className="h-4 w-4" />
              Add Patient
            </Button>
          </Link>
        </div>
      </div>

      {/* Filters bar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary" />
          <input
            type="text"
            placeholder="Search by name, ID, or phone..."
            className="h-9 w-full rounded-lg border border-border bg-surface pl-9 pr-3 text-sm placeholder:text-secondary/60 focus:outline-none focus:ring-1 focus:ring-ring"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="relative" ref={filtersRef}>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setFiltersOpen((open) => !open)}
            aria-expanded={filtersOpen}
          >
            <Filter className="h-4 w-4" />
            Filters
            {activeFilterCount > 0 && (
              <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-white">
                {activeFilterCount}
              </span>
            )}
            <ChevronDown
              className={cn("h-3 w-3 transition-transform", filtersOpen && "rotate-180")}
            />
          </Button>

          {filtersOpen && (
            <div className="absolute left-0 top-full z-20 mt-1 w-64 animate-scale-in rounded-xl border border-border bg-surface p-3 shadow-lg">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-primary">Filters</p>
                {activeFilterCount > 0 && (
                  <button
                    onClick={clearFilters}
                    className="text-[11px] font-medium text-accent hover:text-accent/80"
                  >
                    Clear all
                  </button>
                )}
              </div>

              <div className="mt-3 space-y-3">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-secondary">
                    Status
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {STATUS_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        onClick={() => setStatusFilter(option.value)}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                          statusFilter === option.value
                            ? "border-accent bg-accent-light text-accent"
                            : "border-border text-secondary hover:bg-hover"
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                {bloodGroupOptions.length > 0 && (
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-secondary">
                      Blood Group
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <button
                        onClick={() => setBloodGroupFilter("all")}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                          bloodGroupFilter === "all"
                            ? "border-accent bg-accent-light text-accent"
                            : "border-border text-secondary hover:bg-hover"
                        )}
                      >
                        All
                      </button>
                      {bloodGroupOptions.map((bg) => (
                        <button
                          key={bg}
                          onClick={() => setBloodGroupFilter(bg)}
                          className={cn(
                            "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                            bloodGroupFilter === bg
                              ? "border-accent bg-accent-light text-accent"
                              : "border-border text-secondary hover:bg-hover"
                          )}
                        >
                          {bg}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {activeFilterCount > 0 && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={clearFilters}
            title="Clear filters"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Patients table */}
      <div className="rounded-xl border border-border bg-surface overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-4">
                <div className="h-10 w-10 rounded-full bg-hover animate-pulse" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-48 bg-hover rounded animate-pulse" />
                  <div className="h-3 w-32 bg-hover rounded animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        ) : patients.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-4">
            <Users className="h-12 w-12 text-secondary/40 mb-4" />
            <h3 className="text-sm font-medium text-primary">No patients yet</h3>
            <p className="text-xs text-secondary mt-1 mb-4">
              Add your first patient to get started
            </p>
            <Link href="/patients/new">
              <Button size="sm">
                <Plus className="h-4 w-4" />
                Add Patient
              </Button>
            </Link>
          </div>
        ) : filteredPatients.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-4">
            <Search className="h-12 w-12 text-secondary/40 mb-4" />
            <h3 className="text-sm font-medium text-primary">No matching patients</h3>
            <p className="text-xs text-secondary mt-1 mb-4">
              No patients match the current search or filters
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery("");
                clearFilters();
              }}
            >
              Clear search &amp; filters
            </Button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-4 py-3 text-left text-xs font-medium text-secondary">Patient</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-secondary">ID</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-secondary">Age/Gender</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-secondary">Blood Group</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-secondary">Phone</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-secondary">Diagnosis</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-secondary">Last Visit</th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-secondary">Status</th>
                    <th className="px-4 py-3 text-right text-xs font-medium text-secondary">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pagedPatients.map((patient) => (
                    <tr key={patient.id} className="hover:bg-hover/50 transition-colors">
                      <td className="px-4 py-3">
                        <Link href={`/patients/${patient.id}`} className="flex items-center gap-3">
                          <Avatar name={`${patient.first_name} ${patient.last_name}`} size="md" />
                          <span className="text-sm font-medium text-primary">
                            {patient.first_name} {patient.last_name}
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-sm text-secondary">{patient.id}</td>
                      <td className="px-4 py-3 text-sm text-secondary">
                        {calculateAge(patient.date_of_birth)} yrs /{" "}
                        {patient.gender === "male" ? "M" : "F"}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center rounded-md border border-border px-2 py-0.5 text-xs font-medium text-secondary">
                          {patient.blood_group || "--"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm text-secondary">{patient.phone}</td>
                      <td className="px-4 py-3">
                        <span className="text-sm text-primary">{patient.diagnosis || "--"}</span>
                      </td>
                      <td className="px-4 py-3 text-sm text-secondary">
                        {patient.last_visit ? formatDate(patient.last_visit) : "--"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge status={patient.status as any} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link href={`/patients/${patient.id}`} className="text-xs font-medium text-accent hover:text-accent/80">
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-border px-4 py-3">
              <p className="text-xs text-secondary">
                Showing {startIndex + 1}&ndash;{Math.min(startIndex + PAGE_SIZE, filteredPatients.length)} of{" "}
                {filteredPatients.length} patients
                {filteredPatients.length !== patients.length && (
                  <span className="text-secondary/70"> (filtered from {patients.length})</span>
                )}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1}
                >
                  Previous
                </Button>
                <span className="text-xs text-secondary">
                  Page {currentPage} of {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage >= totalPages}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
