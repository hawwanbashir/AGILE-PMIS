import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as SecureStore from "expo-secure-store";

type MobileUser = {
  id: string;
  fullName: string;
  email: string;
  role: string;
  lgaId: string | null;
};

type ApiError = { error?: string };
type Lga = { id: string; name: string };
type School = { id: string; name: string; lgaId: string };
type Visit = { id: string; visitDate: string; findings: string; status: string; school?: { name: string } | null };
type Asset = { id: string; assetCode: string; assetName: string; category: string; condition: string; status: string; quantity: number; school: { id: string; name: string } };
type AssetInspection = { id: string; condition: string; inspectionDate: string; findings: string; recommendedAction: string | null; asset: { assetCode: string; assetName: string; school?: { name: string } } };
type MobileSession = { id: string; deviceLabel: string; createdAt: string; expiresAt: string; lastUsedAt: string | null; isCurrent: boolean };

const TOKEN_KEY = "agilemis.mobile.access-token";
const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
const HAS_SECURE_API_URL = API_BASE_URL.startsWith("https://");

function localDateInput() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

async function readJson<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T & ApiError;
  if (!response.ok) throw new Error(data.error || "The request could not be completed.");
  return data;
}

export default function App() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [deviceLabel, setDeviceLabel] = useState("AGILEMIS field device");
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<MobileUser | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [lgas, setLgas] = useState<Lga[]>([]);
  const [schools, setSchools] = useState<School[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetInspections, setAssetInspections] = useState<AssetInspection[]>([]);
  const [sessions, setSessions] = useState<MobileSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [revokingSessionId, setRevokingSessionId] = useState("");
  const [selectedAssetId, setSelectedAssetId] = useState("");
  const [inspectionCondition, setInspectionCondition] = useState("GOOD");
  const [inspectionFunctional, setInspectionFunctional] = useState(true);
  const [inspectionFindings, setInspectionFindings] = useState("");
  const [inspectionAction, setInspectionAction] = useState("");
  const [inspectionDate, setInspectionDate] = useState(localDateInput());
  const [nextInspectionDate, setNextInspectionDate] = useState("");
  const [submittingInspection, setSubmittingInspection] = useState(false);
  const [fieldLoading, setFieldLoading] = useState(false);
  const [fieldError, setFieldError] = useState("");
  const [selectedLgaId, setSelectedLgaId] = useState("");
  const [selectedSchoolId, setSelectedSchoolId] = useState("");
  const [visitDate, setVisitDate] = useState(localDateInput());
  const [findings, setFindings] = useState("");
  const [recommendations, setRecommendations] = useState("");
  const [submittingVisit, setSubmittingVisit] = useState(false);

  const loadProfile = useCallback(async (accessToken: string) => {
    if (!HAS_SECURE_API_URL) throw new Error("Set EXPO_PUBLIC_API_URL to an HTTPS AGILEMIS staging URL.");
    const response = await fetch(`${API_BASE_URL}/api/mobile/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
    });
    const data = await readJson<{ user: MobileUser }>(response);
    setUser(data.user);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (!HAS_SECURE_API_URL) {
          if (active) setError("Configure EXPO_PUBLIC_API_URL with an HTTPS staging URL before signing in.");
          return;
        }
        const stored = await SecureStore.getItemAsync(TOKEN_KEY);
        if (!stored) return;
        await loadProfile(stored);
        if (active) setToken(stored);
      } catch (e) {
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        if (active) setError(e instanceof Error ? e.message : "Your mobile session has expired. Sign in again.");
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => { active = false; };
  }, [loadProfile]);


  const loadFieldData = useCallback(async (accessToken: string) => {
    setFieldLoading(true); setFieldError("");
    const headers = { Authorization: "Bearer " + accessToken, Accept: "application/json" };
    try {
      const responses = await Promise.all([
        fetch(API_BASE_URL + "/api/lgas", { headers }),
        fetch(API_BASE_URL + "/api/schools", { headers }),
        fetch(API_BASE_URL + "/api/monitoring-visits", { headers }),
        fetch(API_BASE_URL + "/api/school-assets", { headers }),
        fetch(API_BASE_URL + "/api/school-assets/inspections", { headers }),
      ]);
      const results = await Promise.allSettled([
        readJson<Lga[]>(responses[0]),
        readJson<School[]>(responses[1]),
        readJson<{ visits: Visit[] }>(responses[2]),
        readJson<Asset[]>(responses[3]),
        readJson<AssetInspection[]>(responses[4]),
      ]);
      const errors: string[] = [];
      if (results[0].status === "fulfilled") setLgas(results[0].value); else errors.push("LGA list unavailable");
      if (results[1].status === "fulfilled") setSchools(results[1].value); else errors.push("School list unavailable");
      if (results[2].status === "fulfilled") setVisits(results[2].value.visits ?? []); else errors.push("Monitoring visit access unavailable");
      if (results[3].status === "fulfilled") setAssets(results[3].value); else errors.push("School asset register unavailable");
      if (results[4].status === "fulfilled") setAssetInspections(results[4].value); else errors.push("Asset inspection history unavailable");
      if (errors.length) setFieldError(errors.join("; ") + ". Your account permissions may limit some mobile functions.");
    } catch (e) {
      setFieldError(e instanceof Error ? e.message : "Unable to load field data.");
    } finally { setFieldLoading(false); }
  }, []);

  useEffect(() => {
    if (token) void loadFieldData(token);
    else { setLgas([]); setSchools([]); setVisits([]); setAssets([]); setAssetInspections([]); }
  }, [token, loadFieldData]);

  const loadSessions = useCallback(async (accessToken: string) => {
    setSessionsLoading(true);
    try {
      const response = await fetch(API_BASE_URL + "/api/mobile/auth/sessions", {
        headers: { Authorization: "Bearer " + accessToken, Accept: "application/json" },
      });
      const data = await readJson<{ sessions: MobileSession[] }>(response);
      setSessions(data.sessions ?? []);
    } catch (e) {
      setFieldError(e instanceof Error ? e.message : "Unable to load mobile device sessions.");
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) void loadSessions(token);
    else setSessions([]);
  }, [token, loadSessions]);

  async function revokeSession(session: MobileSession) {
    if (!token || revokingSessionId) return;
    setRevokingSessionId(session.id);
    setFieldError(""); setNotice("");
    try {
      const response = await fetch(API_BASE_URL + "/api/mobile/auth/sessions", {
        method: "DELETE",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ sessionId: session.id }),
      });
      await readJson<{ success: boolean }>(response);
      if (session.isCurrent) {
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        setToken(null); setUser(null);
        setNotice("This device session was revoked. Sign in again to continue.");
      } else {
        setNotice("The selected device session was revoked.");
        await loadSessions(token);
      }
    } catch (e) {
      setFieldError(e instanceof Error ? e.message : "Unable to revoke the selected device session.");
    } finally {
      setRevokingSessionId("");
    }
  }

  async function submitVisit() {
    if (!token || !selectedLgaId || !selectedSchoolId || !visitDate || !findings.trim()) {
      setFieldError("Select an LGA and school, enter the visit date and findings."); return;
    }
    setSubmittingVisit(true); setFieldError(""); setNotice("");
    try {
      const response = await fetch(API_BASE_URL + "/api/monitoring-visits", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ lgaId: selectedLgaId, schoolId: selectedSchoolId, visitDate, findings: findings.trim(), recommendations: recommendations.trim() || null }),
      });
      await readJson<{ visit: Visit }>(response);
      setFindings(""); setRecommendations(""); setNotice("Monitoring visit submitted successfully.");
      await loadFieldData(token);
    } catch (e) {
      setFieldError(e instanceof Error ? e.message : "Unable to submit monitoring visit.");
    } finally { setSubmittingVisit(false); }
  }


  async function submitAssetInspection() {
    if (!token || !selectedAssetId || inspectionFindings.trim().length < 5) {
      setFieldError("Select an asset and enter inspection findings of at least five characters."); return;
    }
    setSubmittingInspection(true); setFieldError(""); setNotice("");
    try {
      const response = await fetch(API_BASE_URL + "/api/school-assets/inspections", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          assetId: selectedAssetId, condition: inspectionCondition, functional: inspectionFunctional,
          findings: inspectionFindings.trim(), recommendedAction: inspectionAction.trim() || null,
          inspectionDate, nextInspectionDate: nextInspectionDate || null,
        }),
      });
      await readJson<AssetInspection>(response);
      setInspectionFindings(""); setInspectionAction(""); setNotice("School asset inspection recorded successfully.");
      await loadFieldData(token);
    } catch (e) {
      setFieldError(e instanceof Error ? e.message : "Unable to record asset inspection.");
    } finally { setSubmittingInspection(false); }
  }

  async function signIn() {
    setBusy(true); setError(""); setNotice("");
    try {
      if (!HAS_SECURE_API_URL) throw new Error("Set EXPO_PUBLIC_API_URL to an HTTPS AGILEMIS staging URL.");
      const response = await fetch(`${API_BASE_URL}/api/mobile/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ email: email.trim(), password, deviceLabel: deviceLabel.trim() }),
      });
      const data = await readJson<{ accessToken: string; user: MobileUser }>(response);
      await SecureStore.setItemAsync(TOKEN_KEY, data.accessToken, {
        keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
      });
      setToken(data.accessToken); setUser(data.user); setPassword("");
      setNotice("Signed in securely.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in.");
    } finally { setBusy(false); }
  }

  async function signOut() {
    setBusy(true); setError(""); setNotice("");
    try {
      if (token && HAS_SECURE_API_URL) {
        await fetch(`${API_BASE_URL}/api/mobile/auth/logout`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    } catch {
      // The server token may already be expired or the device may be offline.
    } finally {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
      setToken(null); setUser(null); setBusy(false); setSelectedLgaId(""); setSelectedSchoolId(""); setSelectedAssetId("");
      setFindings(""); setRecommendations(""); setInspectionFindings(""); setInspectionAction(""); setNextInspectionDate("");
      setInspectionCondition("GOOD"); setInspectionFunctional(true); setVisitDate(localDateInput()); setInspectionDate(localDateInput());
      setNotice("The token was removed from this device. If offline, server-side expiry still applies.");
    }
  }

  const canSignIn = Boolean(email.trim() && password && deviceLabel.trim() && !busy && HAS_SECURE_API_URL);
  const canManageAssets = Boolean(user && ["SUPER_ADMIN", "STATE_COORDINATOR", "LGA_OFFICER"].includes(user.role));

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.brandBlock}>
          <Text style={styles.eyebrow}>ZAMFARA STATE</Text>
          <Text style={styles.brand}>AGILEMIS</Text>
          <Text style={styles.subtitle}>Programme Management Information System</Text>
        </View>

        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {notice ? <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text> : null}

        {busy ? (
          <View style={styles.loading}><ActivityIndicator size="large" color="#1d4ed8" /><Text style={styles.muted}>Connecting securely…</Text></View>
        ) : user && token ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Welcome back</Text>
            <Text style={styles.name}>{user.fullName}</Text>
            <Text style={styles.muted}>{user.email}</Text>
            <View style={styles.rule} />
            <Text style={styles.label}>SYSTEM ROLE</Text><Text style={styles.value}>{user.role.replaceAll("_", " ")}</Text>
            <Text style={styles.label}>ASSIGNED LGA</Text><Text style={styles.value}>{user.lgaId ?? "State-wide access"}</Text>
            <View style={styles.secureTag}><Text style={styles.secureText}>SECURE SESSION ACTIVE</Text></View>
            <Text style={styles.label}>SIGNED-IN DEVICES</Text>
            {sessionsLoading ? <ActivityIndicator color="#1d4ed8" /> : sessions.length === 0 ? <Text style={styles.muted}>No other active device sessions.</Text> : sessions.map(session => (
              <View key={session.id} style={styles.sessionCard}>
                <Text style={styles.visitTitle}>{session.deviceLabel}{session.isCurrent ? " · THIS DEVICE" : ""}</Text>
                <Text style={styles.muted}>Created: {new Date(session.createdAt).toLocaleString()}</Text>
                <Text style={styles.muted}>Last used: {session.lastUsedAt ? new Date(session.lastUsedAt).toLocaleString() : "Not recorded"} · Expires: {new Date(session.expiresAt).toLocaleDateString()}</Text>
                <Pressable accessibilityRole="button" disabled={Boolean(revokingSessionId)} onPress={() => revokeSession(session)} style={[styles.revokeButton, Boolean(revokingSessionId) && styles.disabled]}>
                  <Text style={styles.revokeButtonText}>{revokingSessionId === session.id ? "Revoking…" : session.isCurrent ? "Revoke this device" : "Revoke device"}</Text>
                </Pressable>
              </View>
            ))}
            <View style={styles.rule} />
            <Text style={styles.panelTitle}>Field monitoring</Text>
            {fieldError ? <Text accessibilityRole="alert" style={styles.error}>{fieldError}</Text> : null}
            {fieldLoading ? <ActivityIndicator color="#1d4ed8" /> : null}
            <Text style={styles.label}>SELECT LGA</Text>
            <View style={styles.choiceList}>{lgas.map(item => <Pressable key={item.id} onPress={() => { setSelectedLgaId(item.id); setSelectedSchoolId(""); }} style={[styles.choice, selectedLgaId === item.id && styles.choiceSelected]}><Text style={[styles.choiceText, selectedLgaId === item.id && styles.choiceTextSelected]}>{item.name}</Text></Pressable>)}</View>
            <Text style={styles.label}>SELECT SCHOOL</Text>
            <View style={styles.choiceList}>{schools.filter(item => !selectedLgaId || item.lgaId === selectedLgaId).slice(0, 80).map(item => <Pressable key={item.id} onPress={() => setSelectedSchoolId(item.id)} style={[styles.choice, selectedSchoolId === item.id && styles.choiceSelected]}><Text style={[styles.choiceText, selectedSchoolId === item.id && styles.choiceTextSelected]}>{item.name}</Text></Pressable>)}</View>
            <Text style={styles.label}>VISIT DATE (YYYY-MM-DD)</Text>
            <TextInput value={visitDate} onChangeText={setVisitDate} placeholder="YYYY-MM-DD" style={styles.input} />
            <Text style={styles.label}>FIELD FINDINGS</Text>
            <TextInput multiline value={findings} onChangeText={setFindings} placeholder="Record monitoring findings" style={[styles.input, styles.multiline]} />
            <Text style={styles.label}>RECOMMENDATIONS (OPTIONAL)</Text>
            <TextInput multiline value={recommendations} onChangeText={setRecommendations} placeholder="Recommended actions" style={[styles.input, styles.multiline]} />
            <Pressable accessibilityRole="button" disabled={submittingVisit || fieldLoading} onPress={submitVisit} style={[styles.primaryButton, (submittingVisit || fieldLoading) && styles.disabled]}><Text style={styles.primaryButtonText}>{submittingVisit ? "Submitting…" : "Submit monitoring visit"}</Text></Pressable>
            <Text style={styles.label}>RECENT MONITORING VISITS</Text>
            {visits.length === 0 ? <Text style={styles.muted}>No visits available or your account cannot read monitoring visits.</Text> : visits.slice(0, 20).map(item => <View key={item.id} style={styles.visitCard}><Text style={styles.visitTitle}>{item.school?.name ?? "Project / field visit"}</Text><Text style={styles.muted}>{String(item.visitDate).slice(0, 10)} · {item.status}</Text><Text numberOfLines={3} style={styles.visitBody}>{item.findings}</Text></View>)}
            <Text style={styles.label}>SCHOOL ASSET REGISTER</Text>
            {assets.length === 0 ? <Text style={styles.muted}>No assets available or your account cannot read the asset register.</Text> : assets.slice(0, 100).map(item => <Pressable key={item.id} onPress={() => setSelectedAssetId(item.id)} style={[styles.assetCard, selectedAssetId === item.id && styles.assetCardSelected]}><Text style={styles.visitTitle}>{item.assetCode} · {item.assetName}</Text><Text style={styles.muted}>{item.school.name} · {item.category} · Qty {item.quantity}</Text><Text style={styles.muted}>Condition: {item.condition} · Status: {item.status}</Text></Pressable>)}
            {canManageAssets ? <>
              <Text style={styles.label}>RECORD ASSET CONDITION INSPECTION</Text>
              <Text style={styles.muted}>{selectedAssetId ? "Selected asset: " + (assets.find(item => item.id === selectedAssetId)?.assetCode ?? selectedAssetId) : "Select an asset from the register above."}</Text>
              <Text style={styles.label}>CONDITION</Text>
              <View style={styles.choiceList}>{["EXCELLENT", "GOOD", "FAIR", "POOR", "CRITICAL"].map(value => <Pressable key={value} onPress={() => setInspectionCondition(value)} style={[styles.choice, inspectionCondition === value && styles.choiceSelected]}><Text style={[styles.choiceText, inspectionCondition === value && styles.choiceTextSelected]}>{value}</Text></Pressable>)}</View>
              <Pressable onPress={() => setInspectionFunctional(value => !value)} style={[styles.choice, inspectionFunctional ? styles.choiceSelected : styles.assetCard]}><Text style={styles.choiceText}>{inspectionFunctional ? "FUNCTIONAL · Tap to mark non-functional" : "NOT FUNCTIONAL · Tap to mark functional"}</Text></Pressable>
              <Text style={styles.label}>INSPECTION DATE (YYYY-MM-DD)</Text>
              <TextInput value={inspectionDate} onChangeText={setInspectionDate} placeholder="YYYY-MM-DD" style={styles.input} />
              <Text style={styles.label}>NEXT INSPECTION DATE (OPTIONAL)</Text>
              <TextInput value={nextInspectionDate} onChangeText={setNextInspectionDate} placeholder="YYYY-MM-DD" style={styles.input} />
              <Text style={styles.label}>INSPECTION FINDINGS</Text>
              <TextInput multiline value={inspectionFindings} onChangeText={setInspectionFindings} placeholder="Describe the asset condition and findings" style={[styles.input, styles.multiline]} />
              <Text style={styles.label}>RECOMMENDED ACTION (OPTIONAL)</Text>
              <TextInput multiline value={inspectionAction} onChangeText={setInspectionAction} placeholder="Repairs, replacement or follow-up actions" style={[styles.input, styles.multiline]} />
              <Pressable accessibilityRole="button" disabled={submittingInspection || fieldLoading || !selectedAssetId} onPress={submitAssetInspection} style={[styles.primaryButton, (submittingInspection || fieldLoading || !selectedAssetId) && styles.disabled]}><Text style={styles.primaryButtonText}>{submittingInspection ? "Saving inspection…" : "Save asset inspection"}</Text></Pressable>
            </> : <Text style={styles.small}>Your role has read-only asset access. An authorized asset manager can record condition inspections.</Text>}
            <Text style={styles.label}>RECENT ASSET INSPECTIONS</Text>
            {assetInspections.length === 0 ? <Text style={styles.muted}>No asset inspections available.</Text> : assetInspections.slice(0, 15).map(item => <View key={item.id} style={styles.visitCard}><Text style={styles.visitTitle}>{item.asset.assetCode} · {item.asset.assetName}</Text><Text style={styles.muted}>{item.asset.school?.name ?? "School"} · {String(item.inspectionDate).slice(0, 10)} · {item.condition}</Text><Text numberOfLines={3} style={styles.visitBody}>{item.findings}</Text></View>)}
            <Pressable accessibilityRole="button" onPress={signOut} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Sign out</Text></Pressable>
            <Text style={styles.small}>Online-only field workflow. Records are submitted directly to AGILEMIS; beneficiary and safeguarding records are not cached on this device.</Text>
          </View>
        ) : (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Staff sign in</Text>
            <Text style={styles.helper}>Use the account created by your AGILEMIS administrator.</Text>
            <Text style={styles.label}>EMAIL ADDRESS</Text>
            <TextInput autoCapitalize="none" autoComplete="email" keyboardType="email-address" value={email} onChangeText={setEmail} placeholder="name@organisation.org" placeholderTextColor="#94a3b8" style={styles.input} />
            <Text style={styles.label}>PASSWORD</Text>
            <TextInput secureTextEntry value={password} onChangeText={setPassword} placeholder="Enter your password" placeholderTextColor="#94a3b8" style={styles.input} />
            <Text style={styles.label}>DEVICE LABEL</Text>
            <TextInput value={deviceLabel} onChangeText={setDeviceLabel} maxLength={80} placeholder="e.g. Field tablet 01" placeholderTextColor="#94a3b8" style={styles.input} />
            <Pressable accessibilityRole="button" disabled={!canSignIn} onPress={signIn} style={[styles.primaryButton, !canSignIn && styles.disabled]}><Text style={styles.primaryButtonText}>Sign in</Text></Pressable>
            <Text style={styles.small}>Access tokens are kept in device secure storage, expire automatically and are checked against your current account permissions.</Text>
          </View>
        )}
        <Text style={styles.footer}>AGILEMIS · Secure programme operations</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f1f5f9" },
  content: { flexGrow: 1, justifyContent: "center", padding: 24, paddingTop: 48, paddingBottom: 40 },
  brandBlock: { marginBottom: 28 },
  eyebrow: { color: "#1d4ed8", fontSize: 12, fontWeight: "800", letterSpacing: 2 },
  brand: { color: "#0f172a", fontSize: 34, fontWeight: "900", marginTop: 6 },
  subtitle: { color: "#64748b", fontSize: 14, marginTop: 4 },
  panel: { backgroundColor: "#ffffff", borderRadius: 18, padding: 22, borderWidth: 1, borderColor: "#e2e8f0" },
  panelTitle: { color: "#0f172a", fontSize: 22, fontWeight: "800", marginBottom: 8 },
  helper: { color: "#64748b", fontSize: 13, lineHeight: 19, marginBottom: 20 },
  label: { color: "#475569", fontSize: 11, fontWeight: "800", letterSpacing: 1, marginTop: 16, marginBottom: 7 },
  input: { borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 10, paddingHorizontal: 13, paddingVertical: 12, color: "#0f172a", fontSize: 15, backgroundColor: "#fff" },
  primaryButton: { marginTop: 24, backgroundColor: "#1d4ed8", padding: 15, borderRadius: 10, alignItems: "center" },
  primaryButtonText: { color: "#fff", fontSize: 15, fontWeight: "800" },
  disabled: { opacity: 0.45 },
  secondaryButton: { marginTop: 22, borderWidth: 1, borderColor: "#cbd5e1", padding: 14, borderRadius: 10, alignItems: "center" },
  secondaryButtonText: { color: "#1e293b", fontWeight: "800" },
  name: { color: "#0f172a", fontSize: 20, fontWeight: "800", marginTop: 8 },
  muted: { color: "#64748b", fontSize: 13, marginTop: 5 },
  rule: { height: 1, backgroundColor: "#e2e8f0", marginVertical: 20 },
  value: { color: "#0f172a", fontSize: 15, fontWeight: "700" },
  secureTag: { backgroundColor: "#dcfce7", alignSelf: "flex-start", borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7, marginTop: 20 },
  secureText: { color: "#166534", fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  choiceList: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#fff" },
  choiceSelected: { borderColor: "#1d4ed8", backgroundColor: "#dbeafe" },
  choiceText: { color: "#334155", fontSize: 12 },
  choiceTextSelected: { color: "#1e40af", fontWeight: "800" },
  multiline: { minHeight: 86, textAlignVertical: "top" },
  visitCard: { borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 10, padding: 12, marginTop: 8 },
  sessionCard: { borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 10, padding: 12, marginTop: 8, backgroundColor: "#f8fafc" },
  revokeButton: { alignSelf: "flex-start", marginTop: 10, borderWidth: 1, borderColor: "#fecaca", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  revokeButtonText: { color: "#b91c1c", fontSize: 12, fontWeight: "800" },
  assetCard: { borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 10, padding: 12, marginTop: 8, backgroundColor: "#fff" },
  assetCardSelected: { borderColor: "#1d4ed8", backgroundColor: "#dbeafe" },
  visitTitle: { color: "#0f172a", fontSize: 14, fontWeight: "800" },
  visitBody: { color: "#334155", fontSize: 12, lineHeight: 18, marginTop: 6 },
  small: { color: "#64748b", fontSize: 11, lineHeight: 17, marginTop: 18 },
  error: { color: "#991b1b", backgroundColor: "#fee2e2", borderRadius: 10, padding: 12, marginBottom: 16, fontSize: 13 },
  notice: { color: "#166534", backgroundColor: "#dcfce7", borderRadius: 10, padding: 12, marginBottom: 16, fontSize: 13 },
  loading: { alignItems: "center", padding: 40 },
  footer: { textAlign: "center", color: "#94a3b8", fontSize: 11, marginTop: 28 },
});
