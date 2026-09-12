import { NextResponse } from "next/server";
import { generateICSFile } from "@/lib/calendar";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  // A session is required; RLS then limits the row to the caller's clinic (or
  // to a patient's own appointment), so a guessed UUID returns nothing.
  try {
    await requireUser();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: "Appointment ID required" }, { status: 400 });
    }

    const db = await createClient();
    const { data: apt, error } = await db
      .from("appointments")
      .select("*")
      .eq("id", id)
      .single();

    if (error || !apt) {
      return NextResponse.json({ error: "Appointment not found" }, { status: 404 });
    }

    const patientName = apt.patient_name || "Patient";
    const doctorName = apt.doctor_name || "Doctor";

    const event = {
      id: apt.id,
      title: `Appointment with ${doctorName} - ${patientName}`,
      description: `Appointment type: ${apt.type || "Consultation"}\\nDoctor: ${doctorName}\\nPatient: ${patientName}`,
      date: apt.appointment_date,
      time: apt.appointment_time || "09:00",
      durationMinutes: 30,
      location: "DocCare Clinic",
      doctorName,
      patientName,
    };

    const icsContent = generateICSFile(event);

    return new NextResponse(icsContent, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="appointment-${apt.id.slice(0, 8)}.ics"`,
      },
    });
  } catch (error: any) {
    console.error("ICS generation error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to generate calendar file" },
      { status: 500 }
    );
  }
}
